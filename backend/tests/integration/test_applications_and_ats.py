from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any
from unittest.mock import AsyncMock

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import NotFoundError
from app.core.security import hash_password
from app.core.storage import BucketType, StoredObjectMetadata, get_storage_service
from app.main import create_app
from app.modules.audit.models import AuditLog
from app.modules.documents.models import FileRecord
from app.modules.users.models import User, UserPermission
from app.modules.users.permissions import Permission, UserRole
from app.seed import seed_super_admin


class InMemoryATSStorage:
    """In-memory mock of Backblaze B2 StorageService for application & CV tests."""

    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], bytes] = {}

    async def create_presigned_put_url(
        self,
        *,
        bucket_type: BucketType,
        storage_key: str,
        content_type: str,
        content_length: int,
        expires_in: int | None = None,
    ) -> str:
        return f"https://b2.example.test/upload/{bucket_type}/{storage_key}"

    async def create_presigned_get_url(
        self,
        *,
        bucket_type: BucketType,
        storage_key: str,
        filename: str,
        content_type: str,
        disposition: str = "attachment",
        expires_in: int | None = None,
    ) -> str:
        return f"https://b2.example.test/download/{bucket_type}/{storage_key}?name={filename}&disposition={disposition}"

    def get_public_object_url(self, storage_key: str) -> str:
        return f"https://cdn.example.test/{storage_key}"

    async def head_object(
        self,
        *,
        bucket_type: BucketType,
        storage_key: str,
    ) -> StoredObjectMetadata:
        data = self.objects.get((bucket_type, storage_key))
        if data is None:
            raise NotFoundError("Object not found", code="STORAGE_OBJECT_NOT_FOUND")
        return StoredObjectMetadata(
            content_length=len(data),
            content_type="application/pdf",
            etag='"mock-etag"',
        )

    async def get_object_bytes(
        self,
        *,
        bucket_type: BucketType,
        storage_key: str,
        byte_range: str | None = None,
    ) -> bytes:
        data = self.objects.get((bucket_type, storage_key))
        if data is None:
            raise NotFoundError("Object not found", code="STORAGE_OBJECT_NOT_FOUND")
        if byte_range == "bytes=0-4":
            return data[:5]
        return data


@pytest.fixture
def fake_storage() -> InMemoryATSStorage:
    return InMemoryATSStorage()


@pytest.fixture
async def ats_client(
    test_settings: Settings,
    db_session: AsyncSession,
    redis_client: Any,
    arq_pool_mock: AsyncMock,
    fake_storage: InMemoryATSStorage,
) -> Any:
    from httpx import ASGITransport

    from app.core.database import get_db
    from app.core.redis import get_arq_pool, get_redis

    @asynccontextmanager
    async def _noop_lifespan(_app: Any) -> Any:
        yield

    app = create_app(test_settings)
    app.router.lifespan_context = _noop_lifespan

    async def override_get_db() -> Any:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_redis] = lambda: redis_client
    app.dependency_overrides[get_arq_pool] = lambda: arq_pool_mock
    app.dependency_overrides[get_storage_service] = lambda: fake_storage

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as client:
        yield client


async def _login(client: AsyncClient, email: str, password: str) -> str:
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return str(resp.json()["access_token"])


async def _create_user(
    db: AsyncSession,
    *,
    email: str,
    full_name: str = "Candidate User",
    verified: bool = True,
    role: str = UserRole.USER.value,
    permissions: list[str] | None = None,
) -> User:
    user = User(
        email=email,
        password_hash=hash_password("StrongPass123!"),
        full_name=full_name,
        role=role,
        is_active=True,
        email_verified_at=datetime.now(UTC) if verified else None,
    )
    db.add(user)
    await db.flush()
    for perm in permissions or []:
        db.add(UserPermission(user_id=user.id, permission=perm))
    await db.commit()
    return user


async def _upload_verified_cv(
    client: AsyncClient,
    token: str,
    storage: InMemoryATSStorage,
    *,
    title: str = "Primary CV",
) -> str:
    pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"
    intent = await client.post(
        "/api/v1/cvs/upload-url",
        headers={"Authorization": f"Bearer {token}"},
        json={"title": title, "filename": "resume.pdf", "size_bytes": len(pdf_bytes)},
    )
    assert intent.status_code == 201, intent.text
    payload = intent.json()
    storage.objects[("PRIVATE", payload["storage_key"])] = pdf_bytes

    confirm = await client.post(
        f"/api/v1/cvs/{payload['cv_id']}/confirm",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert confirm.status_code == 200, confirm.text
    return str(payload["cv_id"])


async def _create_published_job(
    client: AsyncClient,
    db: AsyncSession,
    settings: Settings,
) -> str:
    await seed_super_admin(db, settings)
    admin_token = await _login(
        client, settings.SEED_SUPER_ADMIN_EMAIL, settings.SEED_SUPER_ADMIN_PASSWORD
    )

    comp = await client.post(
        "/api/v1/admin/companies",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"name": "TechSphere Labs", "location": "Kathmandu"},
    )
    assert comp.status_code == 201, comp.text
    company_id = comp.json()["id"]

    job = await client.post(
        "/api/v1/admin/jobs",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "title": "Senior Backend Engineer",
            "company_id": company_id,
            "description_html": "<p>Build scalable APIs.</p>",
            "work_mode": "REMOTE",
            "job_type": "FULL_TIME",
            "experience_level": "SENIOR",
            "status": "PUBLISHED",
        },
    )
    assert job.status_code == 201, job.text
    return str(job.json()["id"])


async def test_application_lifecycle_duplicate_and_unverified_guards(
    ats_client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
    fake_storage: InMemoryATSStorage,
    arq_pool_mock: AsyncMock,
) -> None:
    job_id = await _create_published_job(ats_client, db_session, test_settings)

    # 1. Unverified email cannot apply -> 403
    await _create_user(db_session, email="unverified@example.com", verified=False)
    unverified_token = await _login(ats_client, "unverified@example.com", "StrongPass123!")
    unverified_cv_id = await _upload_verified_cv(ats_client, unverified_token, fake_storage)
    resp_unverified = await ats_client.post(
        "/api/v1/applications",
        headers={"Authorization": f"Bearer {unverified_token}"},
        json={"job_id": job_id, "cv_id": unverified_cv_id},
    )
    assert resp_unverified.status_code == 403

    # 2. Verified candidate applies -> 201 + email enqueued
    await _create_user(db_session, email="alice@example.com", full_name="Alice Dev", verified=True)
    alice_token = await _login(ats_client, "alice@example.com", "StrongPass123!")
    cv_id = await _upload_verified_cv(ats_client, alice_token, fake_storage)

    apply_resp = await ats_client.post(
        "/api/v1/applications",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"job_id": job_id, "cv_id": cv_id, "cover_letter": "Excited to join!"},
    )
    assert apply_resp.status_code == 201, apply_resp.text
    app_id = apply_resp.json()["id"]
    assert apply_resp.json()["status"] == "SUBMITTED"
    assert arq_pool_mock.enqueue_job.called

    # 3. Duplicate application -> 409
    dup_resp = await ats_client.post(
        "/api/v1/applications",
        headers={"Authorization": f"Bearer {alice_token}"},
        json={"job_id": job_id, "cv_id": cv_id},
    )
    assert dup_resp.status_code == 409

    # 4. Candidate lists applications and inspects timeline
    me_list = await ats_client.get(
        "/api/v1/applications/me",
        headers={"Authorization": f"Bearer {alice_token}"},
    )
    assert me_list.status_code == 200
    assert me_list.json()["meta"]["total_items"] == 1

    me_detail = await ats_client.get(
        f"/api/v1/applications/me/{app_id}",
        headers={"Authorization": f"Bearer {alice_token}"},
    )
    assert me_detail.status_code == 200
    assert len(me_detail.json()["history"]) == 1
    assert me_detail.json()["history"][0]["to_status"] == "SUBMITTED"

    # 5. Admin transitions status + writes history + audit_logs
    admin_token = await _login(
        ats_client,
        test_settings.SEED_SUPER_ADMIN_EMAIL,
        test_settings.SEED_SUPER_ADMIN_PASSWORD,
    )
    status_resp = await ats_client.patch(
        f"/api/v1/admin/applications/{app_id}/status",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"status": "SHORTLISTED", "note": "Strong Python background"},
    )
    assert status_resp.status_code == 200, status_resp.text
    assert status_resp.json()["status"] == "SHORTLISTED"
    assert len(status_resp.json()["history"]) == 2

    audit_row = (
        await db_session.execute(
            select(AuditLog).where(
                AuditLog.action == "application.status_updated",
                AuditLog.resource_id == app_id,
            )
        )
    ).scalar_one_or_none()
    assert audit_row is not None

    # 6. Candidate withdraws application
    withdraw_resp = await ats_client.post(
        f"/api/v1/applications/me/{app_id}/withdraw",
        headers={"Authorization": f"Bearer {alice_token}"},
    )
    assert withdraw_resp.status_code == 200
    assert withdraw_resp.json()["status"] == "WITHDRAWN"


async def test_adr03_soft_deleted_cv_and_audited_admin_download(
    ats_client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
    fake_storage: InMemoryATSStorage,
) -> None:
    job_id = await _create_published_job(ats_client, db_session, test_settings)

    await _create_user(
        db_session, email="bob@example.com", full_name="Bob Applicant", verified=True
    )
    bob_token = await _login(ats_client, "bob@example.com", "StrongPass123!")
    cv_id = await _upload_verified_cv(ats_client, bob_token, fake_storage, title="Bob CV")

    apply_resp = await ats_client.post(
        "/api/v1/applications",
        headers={"Authorization": f"Bearer {bob_token}"},
        json={"job_id": job_id, "cv_id": cv_id},
    )
    assert apply_resp.status_code == 201
    app_id = apply_resp.json()["id"]

    # Candidate soft-deletes CV -> removed from library, FileRecord stays VERIFIED (ADR-03)
    del_resp = await ats_client.delete(
        f"/api/v1/cvs/{cv_id}",
        headers={"Authorization": f"Bearer {bob_token}"},
    )
    assert del_resp.status_code == 204

    my_cvs = await ats_client.get(
        "/api/v1/cvs",
        headers={"Authorization": f"Bearer {bob_token}"},
    )
    assert my_cvs.status_code == 200
    assert my_cvs.json() == []

    file_rec = (
        await db_session.execute(select(FileRecord).where(FileRecord.upload_status == "VERIFIED"))
    ).scalar_one_or_none()
    assert file_rec is not None

    # Admin with applications:read ONLY cannot download CV -> 403
    await _create_user(
        db_session,
        email="reviewer@example.com",
        role=UserRole.ADMIN.value,
        permissions=[Permission.APPLICATIONS_READ.value],
    )
    reviewer_token = await _login(ats_client, "reviewer@example.com", "StrongPass123!")
    forbidden_dl = await ats_client.get(
        f"/api/v1/admin/applications/{app_id}/cv/download-url",
        headers={"Authorization": f"Bearer {reviewer_token}"},
    )
    assert forbidden_dl.status_code == 403

    # Admin with candidates:view_cv downloads soft-deleted CV + audit_logs entry written
    await _create_user(
        db_session,
        email="recruiter@example.com",
        role=UserRole.ADMIN.value,
        permissions=[Permission.APPLICATIONS_READ.value, Permission.CANDIDATES_VIEW_CV.value],
    )
    recruiter_token = await _login(ats_client, "recruiter@example.com", "StrongPass123!")
    dl_resp = await ats_client.get(
        f"/api/v1/admin/applications/{app_id}/cv/download-url",
        headers={"Authorization": f"Bearer {recruiter_token}"},
    )
    assert dl_resp.status_code == 200, dl_resp.text
    assert "download_url" in dl_resp.json()

    audit_dl = (
        await db_session.execute(
            select(AuditLog).where(
                AuditLog.action == "candidate_cv.admin_downloaded",
                AuditLog.resource_id == cv_id,
            )
        )
    ).scalar_one_or_none()
    assert audit_dl is not None
    assert audit_dl.metadata_json.get("cv_is_deleted") is True

    # Admin inline preview issues inline URL and records candidate_cv.admin_previewed audit log
    preview_resp = await ats_client.get(
        f"/api/v1/admin/applications/{app_id}/cv/download-url?disposition=inline",
        headers={"Authorization": f"Bearer {recruiter_token}"},
    )
    assert preview_resp.status_code == 200, preview_resp.text
    assert "disposition=inline" in preview_resp.json()["download_url"]

    audit_preview = (
        await db_session.execute(
            select(AuditLog).where(
                AuditLog.action == "candidate_cv.admin_previewed",
                AuditLog.resource_id == cv_id,
            )
        )
    ).scalar_one_or_none()
    assert audit_preview is not None
    assert audit_preview.metadata_json.get("disposition") == "inline"


async def test_consent_filtered_talent_pool(
    ats_client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
    fake_storage: InMemoryATSStorage,
) -> None:
    await seed_super_admin(db_session, test_settings)
    admin_token = await _login(
        ats_client,
        test_settings.SEED_SUPER_ADMIN_EMAIL,
        test_settings.SEED_SUPER_ADMIN_PASSWORD,
    )

    # Candidate A: grants RECRUITMENT_OUTREACH
    cand_a = await _create_user(
        db_session, email="consented@example.com", full_name="Consented Dev"
    )
    tok_a = await _login(ats_client, "consented@example.com", "StrongPass123!")
    cv_a = await _upload_verified_cv(ats_client, tok_a, fake_storage)
    await ats_client.post(
        "/api/v1/candidates/me/consents",
        headers={"Authorization": f"Bearer {tok_a}"},
        json={"consent_type": "RECRUITMENT_OUTREACH", "granted": True},
    )

    # Candidate B: grants then revokes RECRUITMENT_OUTREACH
    await _create_user(db_session, email="revoked@example.com", full_name="Revoked Dev")
    tok_b = await _login(ats_client, "revoked@example.com", "StrongPass123!")
    await ats_client.post(
        "/api/v1/candidates/me/consents",
        headers={"Authorization": f"Bearer {tok_b}"},
        json={"consent_type": "RECRUITMENT_OUTREACH", "granted": True},
    )
    await ats_client.post(
        "/api/v1/candidates/me/consents",
        headers={"Authorization": f"Bearer {tok_b}"},
        json={"consent_type": "RECRUITMENT_OUTREACH", "granted": False},
    )

    pool_resp = await ats_client.get(
        "/api/v1/admin/candidates",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert pool_resp.status_code == 200, pool_resp.text
    ids = [item["user_id"] for item in pool_resp.json()["items"]]
    assert str(cand_a.id) in ids
    assert len(ids) == 1

    # Admin can download consented candidate's CV with audit log
    dl = await ats_client.get(
        f"/api/v1/admin/candidates/{cand_a.id}/cvs/{cv_a}/download-url",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert dl.status_code == 200
    assert "download_url" in dl.json()
