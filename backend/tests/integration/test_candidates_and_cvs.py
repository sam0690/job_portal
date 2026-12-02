from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import NotFoundError
from app.core.storage import BucketType, StoredObjectMetadata, get_storage_service
from app.main import create_app
from app.modules.auth.models import RefreshToken
from app.modules.documents.models import CandidateCV, FileRecord
from app.modules.users.models import User
from app.seed import seed_skills
from app.workers.tasks import cleanup_orphaned_files


class InMemoryStorageService:
    """In-memory mock of Backblaze B2 StorageService for integration tests."""

    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], bytes] = {}
        self.deleted_keys: list[tuple[str, str]] = []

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
        content_type: str = "application/pdf",
        disposition: str = "attachment",
        expires_in: int | None = None,
    ) -> str:
        return f"https://b2.example.test/download/{bucket_type}/{storage_key}?name={filename}&disposition={disposition}"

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

    async def delete_object(
        self,
        *,
        bucket_type: BucketType,
        storage_key: str,
    ) -> None:
        self.objects.pop((bucket_type, storage_key), None)
        self.deleted_keys.append((bucket_type, storage_key))


@pytest.fixture
def fake_storage() -> InMemoryStorageService:
    return InMemoryStorageService()


@pytest.fixture
async def candidate_client(
    test_settings: Settings,
    db_session: AsyncSession,
    redis_client: Any,
    arq_pool_mock: AsyncMock,
    fake_storage: InMemoryStorageService,
) -> Any:
    from httpx import ASGITransport

    from app.core.database import get_db
    from app.core.redis import get_arq_pool, get_redis

    app = create_app(test_settings)
    app.dependency_overrides[get_db] = lambda: db_session
    app.dependency_overrides[get_redis] = lambda: redis_client
    app.dependency_overrides[get_arq_pool] = lambda: arq_pool_mock
    app.dependency_overrides[get_storage_service] = lambda: fake_storage

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as async_client:
        yield async_client


async def _register_and_login(
    client: AsyncClient,
    *,
    email: str,
    full_name: str,
    password: str = "Password123!",
) -> tuple[str, str]:
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": full_name, "password": password},
    )
    assert reg.status_code == 201
    user_id: str = reg.json()["id"]

    login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert login.status_code == 200
    token: str = login.json()["access_token"]
    return user_id, token


async def test_candidate_profile_career_skills_and_completeness(
    candidate_client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    added = await seed_skills(db_session)
    assert added > 0

    _, token = await _register_and_login(
        candidate_client,
        email="profile@example.com",
        full_name="Profile User",
    )
    headers = {"Authorization": f"Bearer {token}"}

    # Initial profile auto-created at 0%
    prof_resp = await candidate_client.get("/api/v1/candidates/me/profile", headers=headers)
    assert prof_resp.status_code == 200
    assert prof_resp.json()["profile_completeness"] == 0

    # Update core profile (+50%)
    upd_resp = await candidate_client.put(
        "/api/v1/candidates/me/profile",
        headers=headers,
        json={
            "headline": "Senior Python Engineer",
            "summary": "Building scalable APIs",
            "location": "Kathmandu",
            "years_of_experience": 6,
            "preferred_job_type": "FULL_TIME",
            "is_open_to_work": True,
        },
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["profile_completeness"] == 50

    # Add education (+15%) and experience (+15%)
    edu_resp = await candidate_client.post(
        "/api/v1/candidates/me/educations",
        headers=headers,
        json={
            "institution": "Tribhuvan University",
            "degree": "B.E. Computer Engineering",
            "start_date": "2016-09-01",
            "end_date": "2020-08-01",
            "is_current": False,
        },
    )
    assert edu_resp.status_code == 201

    exp_resp = await candidate_client.post(
        "/api/v1/candidates/me/experiences",
        headers=headers,
        json={
            "company_name": "TechSphere",
            "job_title": "Backend Engineer",
            "start_date": "2021-01-01",
            "is_current": True,
        },
    )
    assert exp_resp.status_code == 201

    # Search and assign skills (+10%)
    skills_resp = await candidate_client.get("/api/v1/skills?q=python")
    assert skills_resp.status_code == 200
    skill_ids = [s["id"] for s in skills_resp.json()]
    assert len(skill_ids) >= 1

    put_skills = await candidate_client.put(
        "/api/v1/candidates/me/skills",
        headers=headers,
        json={"skill_ids": skill_ids},
    )
    assert put_skills.status_code == 200

    final_prof = await candidate_client.get("/api/v1/candidates/me/profile", headers=headers)
    assert final_prof.status_code == 200
    data = final_prof.json()
    assert data["profile_completeness"] == 90
    assert len(data["educations"]) == 1
    assert len(data["experiences"]) == 1
    assert len(data["skills"]) >= 1


async def test_cv_upload_verify_spoof_rejection_isolation_and_delete(
    candidate_client: AsyncClient,
    fake_storage: InMemoryStorageService,
    arq_pool_mock: AsyncMock,
) -> None:
    _, token_a = await _register_and_login(
        candidate_client,
        email="alice@example.com",
        full_name="Alice Candidate",
    )
    _, token_b = await _register_and_login(
        candidate_client,
        email="bob@example.com",
        full_name="Bob Candidate",
    )
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # 1. Request upload URL for valid PDF
    intent_resp = await candidate_client.post(
        "/api/v1/cvs/upload-url",
        headers=headers_a,
        json={
            "title": "Alice Backend CV",
            "filename": "alice_cv.pdf",
            "content_type": "application/pdf",
            "size_bytes": 128,
        },
    )
    assert intent_resp.status_code == 201
    intent = intent_resp.json()
    cv_id = intent["cv_id"]
    storage_key = intent["storage_key"]
    assert intent["version_number"] == 1

    # Simulate direct browser PUT of valid PDF bytes
    fake_storage.objects[("PRIVATE", storage_key)] = b"%PDF-1.7\n%mock pdf content\n"

    # Cross-user confirm must fail with 403
    forbidden_confirm = await candidate_client.post(
        f"/api/v1/cvs/{cv_id}/confirm",
        headers=headers_b,
    )
    assert forbidden_confirm.status_code == 403

    # Owner confirm succeeds, marks VERIFIED + auto-default
    confirm_resp = await candidate_client.post(
        f"/api/v1/cvs/{cv_id}/confirm",
        headers=headers_a,
    )
    assert confirm_resp.status_code == 200
    confirmed = confirm_resp.json()
    assert confirmed["upload_status"] == "VERIFIED"
    assert confirmed["is_default"] is True
    assert confirmed["sha256_checksum"] is not None

    # Download URL works for owner, forbidden for other user
    dl_resp = await candidate_client.get(
        f"/api/v1/cvs/{cv_id}/download-url",
        headers=headers_a,
    )
    assert dl_resp.status_code == 200
    assert storage_key in dl_resp.json()["download_url"]
    assert "disposition=attachment" in dl_resp.json()["download_url"]

    # Inline preview URL works via ?disposition=inline and /preview-url
    preview_resp = await candidate_client.get(
        f"/api/v1/cvs/{cv_id}/download-url?disposition=inline",
        headers=headers_a,
    )
    assert preview_resp.status_code == 200
    assert "disposition=inline" in preview_resp.json()["download_url"]

    preview_alias_resp = await candidate_client.get(
        f"/api/v1/cvs/{cv_id}/preview-url",
        headers=headers_a,
    )
    assert preview_alias_resp.status_code == 200
    assert "disposition=inline" in preview_alias_resp.json()["download_url"]

    dl_forbidden = await candidate_client.get(
        f"/api/v1/cvs/{cv_id}/download-url",
        headers=headers_b,
    )
    assert dl_forbidden.status_code == 403

    # 2. Spoofed non-PDF upload must fail magic-byte verification
    spoof_intent = (
        await candidate_client.post(
            "/api/v1/cvs/upload-url",
            headers=headers_a,
            json={
                "title": "Spoofed CV",
                "filename": "fake.pdf",
                "content_type": "application/pdf",
                "size_bytes": 64,
            },
        )
    ).json()
    fake_storage.objects[("PRIVATE", spoof_intent["storage_key"])] = b"#!/bin/sh\necho pwned\n"

    spoof_confirm = await candidate_client.post(
        f"/api/v1/cvs/{spoof_intent['cv_id']}/confirm",
        headers=headers_a,
    )
    assert spoof_confirm.status_code == 400
    assert spoof_confirm.json()["error"]["code"] == "INVALID_PDF_FILE"

    # 3. Soft-delete valid CV and verify ARQ delete_b2_object is enqueued
    del_resp = await candidate_client.delete(
        f"/api/v1/cvs/{cv_id}",
        headers=headers_a,
    )
    assert del_resp.status_code == 204
    assert any(
        call.args[0] == "delete_b2_object" and call.kwargs["storage_key"] == storage_key
        for call in arq_pool_mock.enqueue_job.call_args_list
    )


async def test_consent_versioning_and_account_deletion(
    candidate_client: AsyncClient,
    db_session: AsyncSession,
    fake_storage: InMemoryStorageService,
) -> None:
    user_id, token = await _register_and_login(
        candidate_client,
        email="privacy@example.com",
        full_name="Privacy User",
    )
    headers = {"Authorization": f"Bearer {token}"}

    # Grant then withdraw recruitment outreach consent
    c1 = await candidate_client.post(
        "/api/v1/candidates/me/consents",
        headers=headers,
        json={"consent_type": "RECRUITMENT_OUTREACH", "granted": True},
    )
    assert c1.status_code == 200
    assert c1.json()["recruitment_outreach"] is True

    c2 = await candidate_client.post(
        "/api/v1/candidates/me/consents",
        headers=headers,
        json={"consent_type": "RECRUITMENT_OUTREACH", "granted": False},
    )
    assert c2.status_code == 200
    assert c2.json()["recruitment_outreach"] is False
    assert len(c2.json()["history"]) == 2

    # Upload a CV before deleting account
    intent = (
        await candidate_client.post(
            "/api/v1/cvs/upload-url",
            headers=headers,
            json={
                "title": "My CV",
                "filename": "cv.pdf",
                "content_type": "application/pdf",
                "size_bytes": 32,
            },
        )
    ).json()
    fake_storage.objects[("PRIVATE", intent["storage_key"])] = b"%PDF-1.4\nhello"
    await candidate_client.post(f"/api/v1/cvs/{intent['cv_id']}/confirm", headers=headers)

    # Wrong password rejected
    bad_del = await candidate_client.request(
        "DELETE",
        "/api/v1/candidates/me",
        headers=headers,
        json={"password": "WrongPassword!"},
    )
    assert bad_del.status_code == 401

    # Correct password anonymizes user, revokes tokens, soft-deletes CV
    ok_del = await candidate_client.request(
        "DELETE",
        "/api/v1/candidates/me",
        headers=headers,
        json={"password": "Password123!"},
    )
    assert ok_del.status_code == 204

    user_row = (await db_session.execute(select(User).where(User.id == user_id))).scalar_one()
    assert user_row.is_active is False
    assert user_row.deleted_at is not None
    assert user_row.email.startswith("deleted-")
    assert user_row.full_name == "Deleted User"

    active_tokens = (
        (
            await db_session.execute(
                select(RefreshToken).where(
                    RefreshToken.user_id == user_id,
                    RefreshToken.revoked_at.is_(None),
                )
            )
        )
        .scalars()
        .all()
    )
    assert active_tokens == []

    cv_row = (
        await db_session.execute(select(CandidateCV).where(CandidateCV.id == intent["cv_id"]))
    ).scalar_one()
    assert cv_row.deleted_at is not None


async def test_cleanup_orphaned_files_cron(
    db_session: AsyncSession,
    test_settings: Settings,
    fake_storage: InMemoryStorageService,
) -> None:
    stale_key = "cvs/test/stale-pending.pdf"
    recent_key = "cvs/test/recent-pending.pdf"
    verified_key = "cvs/test/old-verified.pdf"

    fake_storage.objects[("PRIVATE", stale_key)] = b"orphan"
    fake_storage.objects[("PRIVATE", recent_key)] = b"recent"
    fake_storage.objects[("PRIVATE", verified_key)] = b"%PDF-1.7"

    old_ts = datetime.now(UTC) - timedelta(hours=30)
    recent_ts = datetime.now(UTC) - timedelta(hours=1)

    stale_file = FileRecord(
        uploaded_by=None,
        bucket_type="PRIVATE",
        storage_key=stale_key,
        original_filename="stale.pdf",
        content_type="application/pdf",
        size_bytes=100,
        upload_status="PENDING",
        created_at=old_ts,
    )
    recent_file = FileRecord(
        uploaded_by=None,
        bucket_type="PRIVATE",
        storage_key=recent_key,
        original_filename="recent.pdf",
        content_type="application/pdf",
        size_bytes=100,
        upload_status="PENDING",
        created_at=recent_ts,
    )
    verified_file = FileRecord(
        uploaded_by=None,
        bucket_type="PRIVATE",
        storage_key=verified_key,
        original_filename="verified.pdf",
        content_type="application/pdf",
        size_bytes=100,
        upload_status="VERIFIED",
        created_at=old_ts,
        verified_at=old_ts,
    )
    db_session.add_all([stale_file, recent_file, verified_file])
    await db_session.commit()

    @asynccontextmanager
    async def _test_session_maker() -> Any:
        yield db_session

    cleaned = await cleanup_orphaned_files(
        {
            "settings": test_settings,
            "storage": fake_storage,
            "session_maker": _test_session_maker,
        }
    )
    assert cleaned == 1

    await db_session.refresh(stale_file)
    await db_session.refresh(recent_file)
    await db_session.refresh(verified_file)

    assert stale_file.upload_status == "DELETED"
    assert ("PRIVATE", stale_key) in fake_storage.deleted_keys
    assert recent_file.upload_status == "PENDING"
    assert verified_file.upload_status == "VERIFIED"
