import re
from unittest.mock import AsyncMock

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.audit.models import AuditLog
from app.modules.users.permissions import Permission
from app.seed import seed_super_admin


def _extract_token_from_email(arq_mock: AsyncMock, call_index: int = -1) -> str:
    call = arq_mock.enqueue_job.call_args_list[call_index]
    text_body: str = call.kwargs["text_body"]
    match = re.search(r"token=([A-Za-z0-9_-]+)", text_body)
    assert match is not None, f"Token not found in email body: {text_body}"
    return match.group(1)


async def test_register_and_verify_email_flow(
    client: AsyncClient,
    arq_pool_mock: AsyncMock,
) -> None:
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "candidate@example.com",
            "full_name": "Jane Candidate",
            "password": "Password123!",
        },
    )
    assert resp.status_code == 201
    user_data = resp.json()
    assert user_data["email"] == "candidate@example.com"
    assert user_data["role"] == "USER"
    assert user_data["email_verified_at"] is None

    assert arq_pool_mock.enqueue_job.await_count == 1
    token = _extract_token_from_email(arq_pool_mock)

    verify_resp = await client.post("/api/v1/auth/verify-email", json={"token": token})
    assert verify_resp.status_code == 200

    # Reusing the same verification token must fail
    reuse_resp = await client.post("/api/v1/auth/verify-email", json={"token": token})
    assert reuse_resp.status_code == 400
    assert reuse_resp.json()["error"]["code"] == "INVALID_VERIFICATION_TOKEN"


async def test_register_duplicate_email_returns_conflict(
    client: AsyncClient,
) -> None:
    payload = {
        "email": "dup@example.com",
        "full_name": "First User",
        "password": "Password123!",
    }
    first = await client.post("/api/v1/auth/register", json=payload)
    assert first.status_code == 201

    second = await client.post("/api/v1/auth/register", json=payload)
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "EMAIL_ALREADY_EXISTS"


async def test_login_me_and_invalid_password(
    client: AsyncClient,
    test_settings: Settings,
) -> None:
    await client.post(
        "/api/v1/auth/register",
        json={
            "email": "login@example.com",
            "full_name": "Login User",
            "password": "Password123!",
        },
    )

    bad_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "WrongPassword1"},
    )
    assert bad_resp.status_code == 401
    assert bad_resp.json()["error"]["code"] == "INVALID_CREDENTIALS"

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "Password123!"},
    )
    assert login_resp.status_code == 200
    body = login_resp.json()
    assert body["token_type"] == "bearer"
    assert test_settings.REFRESH_COOKIE_NAME in login_resp.cookies

    me_resp = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "login@example.com"


async def test_refresh_rotation_and_reuse_revokes_entire_family(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    await client.post(
        "/api/v1/auth/register",
        json={
            "email": "rotate@example.com",
            "full_name": "Rotate User",
            "password": "Password123!",
        },
    )
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "rotate@example.com", "password": "Password123!"},
    )
    assert login_resp.status_code == 200
    old_cookie = login_resp.cookies[test_settings.REFRESH_COOKIE_NAME]

    # First refresh rotates token and issues a new cookie
    refresh_1 = await client.post("/api/v1/auth/refresh")
    assert refresh_1.status_code == 200
    new_cookie = refresh_1.cookies[test_settings.REFRESH_COOKIE_NAME]
    assert new_cookie != old_cookie

    # Replaying the old rotated refresh token triggers family revocation
    client.cookies.set(test_settings.REFRESH_COOKIE_NAME, old_cookie)
    reuse_resp = await client.post("/api/v1/auth/refresh")
    assert reuse_resp.status_code == 401
    assert reuse_resp.json()["error"]["code"] == "REFRESH_TOKEN_REUSED"

    # Even the newer token in the same family is now revoked
    client.cookies.set(test_settings.REFRESH_COOKIE_NAME, new_cookie)
    revoked_resp = await client.post("/api/v1/auth/refresh")
    assert revoked_resp.status_code == 401
    assert revoked_resp.json()["error"]["code"] == "REFRESH_TOKEN_REUSED"

    audit_stmt = select(AuditLog).where(AuditLog.action == "auth.refresh_reuse_detected")
    audit_entries = (await db_session.execute(audit_stmt)).scalars().all()
    assert len(audit_entries) == 2


async def test_logout_revokes_refresh_token(
    client: AsyncClient,
    test_settings: Settings,
) -> None:
    await client.post(
        "/api/v1/auth/register",
        json={
            "email": "logout@example.com",
            "full_name": "Logout User",
            "password": "Password123!",
        },
    )
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "logout@example.com", "password": "Password123!"},
    )
    saved_cookie = login_resp.cookies[test_settings.REFRESH_COOKIE_NAME]

    logout_resp = await client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 200

    client.cookies.set(test_settings.REFRESH_COOKIE_NAME, saved_cookie)
    after_logout = await client.post("/api/v1/auth/refresh")
    assert after_logout.status_code == 401


async def test_forgot_and_reset_password_invalidates_all_sessions(
    client: AsyncClient,
    arq_pool_mock: AsyncMock,
    test_settings: Settings,
) -> None:
    await client.post(
        "/api/v1/auth/register",
        json={
            "email": "reset@example.com",
            "full_name": "Reset User",
            "password": "OldPassword123!",
        },
    )

    login_1 = await client.post(
        "/api/v1/auth/login",
        json={"email": "reset@example.com", "password": "OldPassword123!"},
    )
    cookie_1 = login_1.cookies[test_settings.REFRESH_COOKIE_NAME]

    forgot_resp = await client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "reset@example.com"},
    )
    assert forgot_resp.status_code == 200
    reset_token = _extract_token_from_email(arq_pool_mock)

    reset_resp = await client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": "NewPassword456!"},
    )
    assert reset_resp.status_code == 200

    # Previous refresh token must be revoked
    client.cookies.set(test_settings.REFRESH_COOKIE_NAME, cookie_1)
    stale_refresh = await client.post("/api/v1/auth/refresh")
    assert stale_refresh.status_code == 401

    # Old password fails, new password succeeds
    old_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "reset@example.com", "password": "OldPassword123!"},
    )
    assert old_login.status_code == 401

    new_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "reset@example.com", "password": "NewPassword456!"},
    )
    assert new_login.status_code == 200


async def test_rbac_boundaries_and_seed_idempotency(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    # Seed SUPER_ADMIN twice to verify idempotency
    super_admin, created_first = await seed_super_admin(db_session, test_settings)
    _, created_second = await seed_super_admin(db_session, test_settings)
    assert created_first is True
    assert created_second is False

    # Regular USER cannot access /admin/*
    await client.post(
        "/api/v1/auth/register",
        json={
            "email": "regular@example.com",
            "full_name": "Regular User",
            "password": "Password123!",
        },
    )
    user_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "regular@example.com", "password": "Password123!"},
    )
    user_headers = {"Authorization": f"Bearer {user_login.json()['access_token']}"}
    assert (await client.get("/api/v1/admin/staff", headers=user_headers)).status_code == 403
    assert (await client.get("/api/v1/admin/audit-logs", headers=user_headers)).status_code == 403

    # SUPER_ADMIN logs in and creates an ADMIN with only jobs:write
    sa_login = await client.post(
        "/api/v1/auth/login",
        json={
            "email": super_admin.email,
            "password": test_settings.SEED_SUPER_ADMIN_PASSWORD,
        },
    )
    assert sa_login.status_code == 200
    sa_headers = {"Authorization": f"Bearer {sa_login.json()['access_token']}"}

    perms_resp = await client.get("/api/v1/admin/staff/permissions", headers=sa_headers)
    assert perms_resp.status_code == 200
    assert Permission.AUDIT_READ.value in perms_resp.json()

    create_staff_resp = await client.post(
        "/api/v1/admin/staff",
        headers=sa_headers,
        json={
            "email": "staff@example.com",
            "full_name": "Staff Member",
            "password": "StaffPassword123!",
            "permissions": [Permission.JOBS_WRITE.value],
        },
    )
    assert create_staff_resp.status_code == 201
    staff_id = create_staff_resp.json()["id"]

    # Staff without audit:read is blocked from audit logs and from /admin/staff
    staff_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "staff@example.com", "password": "StaffPassword123!"},
    )
    staff_headers = {"Authorization": f"Bearer {staff_login.json()['access_token']}"}
    assert (await client.get("/api/v1/admin/audit-logs", headers=staff_headers)).status_code == 403
    assert (await client.get("/api/v1/admin/staff", headers=staff_headers)).status_code == 403

    # SUPER_ADMIN grants audit:read to staff
    update_perms = await client.put(
        f"/api/v1/admin/staff/{staff_id}/permissions",
        headers=sa_headers,
        json={"permissions": [Permission.JOBS_WRITE.value, Permission.AUDIT_READ.value]},
    )
    assert update_perms.status_code == 200

    # Staff can now read audit logs
    audit_resp = await client.get("/api/v1/admin/audit-logs", headers=staff_headers)
    assert audit_resp.status_code == 200
    assert audit_resp.json()["meta"]["total_items"] >= 1
