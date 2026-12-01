import base64
import json
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import httpx
import pytest
import respx
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.security import hash_password
from app.modules.audit.models import AuditLog
from app.modules.commerce.gateways import sign_esewa_payload
from app.modules.commerce.models import Order, PaymentTransaction
from app.modules.courses.models import Course, CourseLesson, CourseModule
from app.modules.enrollments.models import Enrollment
from app.modules.users.models import User, UserPermission
from app.modules.users.permissions import Permission, UserRole
from app.seed import seed_super_admin


async def _register_and_login(
    client: AsyncClient,
    db_session: AsyncSession,
    *,
    email: str,
    password: str = "StrongPass123!",
    full_name: str = "Commerce Student",
) -> dict[str, str]:
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": full_name},
    )
    assert reg.status_code == 201
    user = (
        await db_session.execute(select(User).where(User.email == email))
    ).scalar_one()
    user.email_verified_at = datetime.now(UTC)
    await db_session.flush()

    login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


async def _create_admin_with_perms(
    client: AsyncClient,
    db_session: AsyncSession,
    *,
    email: str,
    permissions: list[str],
) -> dict[str, str]:
    password = "AdminPassword123!"
    user = User(
        email=email,
        password_hash=hash_password(password),
        full_name="Finance Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
        email_verified_at=datetime.now(UTC),
    )
    db_session.add(user)
    await db_session.flush()
    for perm in permissions:
        db_session.add(UserPermission(user_id=user.id, permission=perm))
    await db_session.flush()

    login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


async def _create_paid_course(
    db_session: AsyncSession,
    *,
    slug: str = "fastapi-mastery",
    price_npr: Decimal = Decimal("2500.00"),
) -> Course:
    course = Course(
        slug=slug,
        title="FastAPI Mastery",
        instructor_name="Aarav Shrestha",
        description_html="<p>Production FastAPI</p>",
        price_npr=price_npr,
        currency="NPR",
        is_free=False,
        is_published=True,
    )
    db_session.add(course)
    await db_session.flush()
    mod = CourseModule(course_id=course.id, title="Module 1", sort_order=0)
    db_session.add(mod)
    await db_session.flush()
    lesson = CourseLesson(
        module_id=mod.id,
        title="Lesson 1",
        content_type="TEXT",
        content_html="<p>Paid content</p>",
        is_preview=False,
        sort_order=0,
    )
    db_session.add(lesson)
    await db_session.flush()
    return course


def _build_esewa_callback_data(
    *,
    order_id: str,
    total_amount: str,
    settings: Settings,
    transaction_code: str = "ESEWA-TX-999",
    status: str = "COMPLETE",
) -> str:
    signed_field_names = "transaction_code,status,total_amount,transaction_uuid,product_code"
    payload: dict[str, Any] = {
        "transaction_code": transaction_code,
        "status": status,
        "total_amount": total_amount,
        "transaction_uuid": order_id,
        "product_code": settings.ESEWA_PRODUCT_CODE,
        "signed_field_names": signed_field_names,
    }
    payload["signature"] = sign_esewa_payload(
        {k: str(payload[k]) for k in signed_field_names.split(",")},
        signed_field_names,
        settings.ESEWA_SECRET_KEY,
    )
    return base64.b64encode(json.dumps(payload).encode("utf-8")).decode("ascii")


@pytest.mark.asyncio
async def test_esewa_checkout_verification_tamper_rejection_and_refund(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    await seed_super_admin(db_session, test_settings)
    course = await _create_paid_course(db_session, slug="esewa-paid-course")
    student_headers = await _register_and_login(
        client, db_session, email="esewa.student@example.com"
    )

    # Create eSewa order
    create_res = await client.post(
        "/api/v1/orders",
        headers=student_headers,
        json={"course_id": str(course.id), "provider": "ESEWA"},
    )
    assert create_res.status_code == 201
    init_data = create_res.json()
    order_id = init_data["order"]["id"]
    assert init_data["form_action_url"] == test_settings.ESEWA_FORM_URL
    assert init_data["form_fields"]["transaction_uuid"] == order_id

    # Tampered callback amount must fail verification
    tampered_data = _build_esewa_callback_data(
        order_id=order_id,
        total_amount="10",
        settings=test_settings,
    )
    bad_verify = await client.post(
        "/api/v1/payments/esewa/verify",
        headers=student_headers,
        json={"order_id": order_id, "data": tampered_data},
    )
    assert bad_verify.status_code == 422

    # Valid eSewa verification with mocked status endpoint
    valid_data = _build_esewa_callback_data(
        order_id=order_id,
        total_amount="2500",
        settings=test_settings,
    )
    with respx.mock(assert_all_mocked=True) as mock_router:
        mock_router.get(test_settings.ESEWA_STATUS_URL).mock(
            return_value=httpx.Response(
                200,
                json={
                    "product_code": test_settings.ESEWA_PRODUCT_CODE,
                    "transaction_uuid": order_id,
                    "total_amount": 2500,
                    "status": "COMPLETE",
                    "ref_id": "REF-ESEWA-1",
                },
            )
        )
        ok_verify = await client.post(
            "/api/v1/payments/esewa/verify",
            headers=student_headers,
            json={"order_id": order_id, "data": valid_data},
        )
    assert ok_verify.status_code == 200
    assert ok_verify.json()["order"]["status"] == "PAID"
    assert ok_verify.json()["enrollment_id"] is not None
    assert ok_verify.json()["already_processed"] is False

    # Student can now access paid course learning endpoint
    learn_res = await client.get(
        f"/api/v1/enrollments/me/courses/{course.slug}",
        headers=student_headers,
    )
    assert learn_res.status_code == 200

    # Duplicate webhook/verify is idempotent
    dup_res = await client.post(
        "/api/v1/payments/esewa/webhook",
        json={"order_id": order_id, "data": valid_data},
    )
    assert dup_res.status_code == 200
    assert dup_res.json()["already_processed"] is True

    # Admin without orders:manage is forbidden from refunding
    no_perm_admin = await _create_admin_with_perms(
        client,
        db_session,
        email="jobs.only@example.com",
        permissions=[Permission.JOBS_WRITE.value],
    )
    forbidden_refund = await client.post(
        f"/api/v1/admin/orders/{order_id}/refund",
        headers=no_perm_admin,
        json={"reason": "Customer requested refund"},
    )
    assert forbidden_refund.status_code == 403

    # Admin with orders:manage refunds order and revokes enrollment
    finance_admin = await _create_admin_with_perms(
        client,
        db_session,
        email="finance.admin@example.com",
        permissions=[Permission.ORDERS_MANAGE.value],
    )
    refund_res = await client.post(
        f"/api/v1/admin/orders/{order_id}/refund",
        headers=finance_admin,
        json={"reason": "Duplicate purchase"},
    )
    assert refund_res.status_code == 200
    assert refund_res.json()["status"] == "REFUNDED"

    # Enrollment access is now revoked (403)
    revoked_learn = await client.get(
        f"/api/v1/enrollments/me/courses/{course.slug}",
        headers=student_headers,
    )
    assert revoked_learn.status_code == 403

    # Audit log recorded
    audit = (
        await db_session.execute(
            select(AuditLog).where(
                AuditLog.resource_id == str(order_id),
                AuditLog.action == "order.refunded",
            )
        )
    ).scalar_one_or_none()
    assert audit is not None


@pytest.mark.asyncio
async def test_khalti_initiation_and_concurrent_webhook_idempotency(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    course = await _create_paid_course(db_session, slug="khalti-paid-course")
    student_headers = await _register_and_login(
        client, db_session, email="khalti.student@example.com"
    )

    khalti_base = test_settings.KHALTI_BASE_URL.rstrip("/")
    with respx.mock(assert_all_mocked=True) as mock_router:
        mock_router.post(f"{khalti_base}/epayment/initiate/").mock(
            return_value=httpx.Response(
                200,
                json={
                    "pidx": "PIDX-TEST-001",
                    "payment_url": "https://test-pay.khalti.com/?pidx=PIDX-TEST-001",
                },
            )
        )
        create_res = await client.post(
            "/api/v1/orders",
            headers=student_headers,
            json={"course_id": str(course.id), "provider": "KHALTI"},
        )
    assert create_res.status_code == 201
    order_id = create_res.json()["order"]["id"]
    assert create_res.json()["redirect_url"] == "https://test-pay.khalti.com/?pidx=PIDX-TEST-001"

    with respx.mock(assert_all_mocked=True) as mock_router:
        mock_router.post(f"{khalti_base}/epayment/lookup/").mock(
            return_value=httpx.Response(
                200,
                json={
                    "pidx": "PIDX-TEST-001",
                    "total_amount": 250000,
                    "status": "Completed",
                    "transaction_id": "KHALTI-TX-001",
                },
            )
        )
        r1 = await client.post(
            "/api/v1/payments/khalti/webhook",
            json={"order_id": order_id, "pidx": "PIDX-TEST-001"},
        )
        r2 = await client.post(
            "/api/v1/payments/khalti/webhook",
            json={"order_id": order_id, "pidx": "PIDX-TEST-001"},
        )

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["already_processed"] is False
    assert r2.json()["already_processed"] is True

    enrollment_count = (
        await db_session.execute(
            select(func.count(Enrollment.id)).where(Enrollment.course_id == course.id)
        )
    ).scalar_one()
    assert enrollment_count == 1

    succeeded_tx_count = (
        await db_session.execute(
            select(func.count(PaymentTransaction.id)).where(
                PaymentTransaction.order_id == order_id,
                PaymentTransaction.status == "SUCCEEDED",
            )
        )
    ).scalar_one()
    assert succeeded_tx_count == 1


@pytest.mark.asyncio
async def test_manual_bank_transfer_proof_and_admin_approval(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    course = await _create_paid_course(db_session, slug="manual-bank-course")
    student_headers = await _register_and_login(
        client, db_session, email="bank.student@example.com"
    )
    finance_admin = await _create_admin_with_perms(
        client,
        db_session,
        email="bank.admin@example.com",
        permissions=[Permission.ORDERS_MANAGE.value],
    )

    create_res = await client.post(
        "/api/v1/orders",
        headers=student_headers,
        json={"course_id": str(course.id), "provider": "MANUAL_BANK"},
    )
    assert create_res.status_code == 201
    order_id = create_res.json()["order"]["id"]
    assert create_res.json()["manual_instructions"]["account_number"] != ""

    proof_res = await client.post(
        f"/api/v1/orders/{order_id}/manual-proof",
        headers=student_headers,
        json={"manual_reference": "VOUCHER-884422", "manual_note": "Nabil Bank transfer"},
    )
    assert proof_res.status_code == 200
    assert proof_res.json()["manual_reference"] == "VOUCHER-884422"

    approve_res = await client.post(
        f"/api/v1/admin/orders/{order_id}/verify-manual",
        headers=finance_admin,
        json={"note": "Verified on bank statement"},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "PAID"

    my_orders = await client.get("/api/v1/orders/me", headers=student_headers)
    assert my_orders.status_code == 200
    assert my_orders.json()[0]["status"] == "PAID"

    order_row = (
        await db_session.execute(select(Order).where(Order.id == order_id))
    ).scalar_one()
    assert order_row.paid_at is not None
