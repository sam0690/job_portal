from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock

import pytest
from httpx import AsyncClient
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import NotFoundError
from app.core.security import hash_password
from app.core.storage import BucketType, StoredObjectMetadata, get_storage_service
from app.main import create_app
from app.modules.audit.models import AuditLog
from app.modules.candidates.models import Skill
from app.modules.jobs.service import flush_buffered_job_views, sync_scheduled_and_expired_jobs
from app.modules.users.models import User, UserPermission
from app.modules.users.permissions import Permission, UserRole
from app.seed import seed_job_categories, seed_skills, seed_super_admin


class InMemoryPublicStorageService:
    """In-memory mock of Backblaze B2 StorageService for company logo & job tests."""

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
            content_type="image/png",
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
        if byte_range == "bytes=0-11":
            return data[:12]
        return data


@pytest.fixture
def fake_storage() -> InMemoryPublicStorageService:
    return InMemoryPublicStorageService()


@pytest.fixture
async def portal_client(
    test_settings: Settings,
    db_session: AsyncSession,
    redis_client: Any,
    arq_pool_mock: AsyncMock,
    fake_storage: InMemoryPublicStorageService,
) -> Any:
    """Test client wired with in-memory B2 storage."""
    from app.core.database import get_db
    from app.core.redis import get_arq_pool, get_redis

    app = create_app(test_settings)

    async def override_get_db() -> Any:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_redis] = lambda: redis_client
    app.dependency_overrides[get_arq_pool] = lambda: arq_pool_mock
    app.dependency_overrides[get_storage_service] = lambda: fake_storage

    @asynccontextmanager
    async def _client_ctx() -> Any:
        async with AsyncClient(
            transport=__import__("httpx").ASGITransport(app=app),
            base_url="http://testserver",
        ) as async_client:
            yield async_client

    async with _client_ctx() as async_client:
        yield async_client


async def _login(client: AsyncClient, email: str, password: str) -> str:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert resp.status_code == 200, resp.text
    return str(resp.json()["access_token"])


async def _create_verified_user(
    db: AsyncSession,
    *,
    email: str,
    role: str = UserRole.USER.value,
    permissions: list[str] | None = None,
) -> User:
    user = User(
        email=email,
        password_hash=hash_password("StrongPass123!"),
        full_name="Test User",
        role=role,
        is_active=True,
        email_verified_at=datetime.now(UTC),
    )
    db.add(user)
    await db.flush()
    for perm in permissions or []:
        db.add(UserPermission(user_id=user.id, permission=perm))
    await db.commit()
    return user


async def test_companies_and_jobs_rbac_and_logo_upload(
    portal_client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
    fake_storage: InMemoryPublicStorageService,
) -> None:
    await seed_super_admin(db_session, test_settings)
    await _create_verified_user(db_session, email="candidate@example.com")
    await _create_verified_user(
        db_session,
        email="auditonly@example.com",
        role=UserRole.ADMIN.value,
        permissions=[Permission.AUDIT_READ.value],
    )

    cand_token = await _login(portal_client, "candidate@example.com", "StrongPass123!")
    audit_token = await _login(portal_client, "auditonly@example.com", "StrongPass123!")
    super_token = await _login(
        portal_client,
        test_settings.SEED_SUPER_ADMIN_EMAIL,
        test_settings.SEED_SUPER_ADMIN_PASSWORD,
    )

    # Candidate and Admin without jobs:write are blocked
    for token in (cand_token, audit_token):
        r = await portal_client.post(
            "/api/v1/admin/companies",
            json={"name": "TechSphere Labs"},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert r.status_code == 403

    # SUPER_ADMIN creates company
    create_resp = await portal_client.post(
        "/api/v1/admin/companies",
        json={
            "name": "TechSphere Labs",
            "industry": "Software",
            "location": "Kathmandu",
            "website_url": "https://techsphere.dev",
            "description": "Building developer tools.",
        },
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert create_resp.status_code == 201, create_resp.text
    company = create_resp.json()
    company_id = company["id"]
    company_slug = company["slug"]

    # Logo upload intent + spoofed magic bytes rejection + valid PNG confirm
    intent_resp = await portal_client.post(
        f"/api/v1/admin/companies/{company_id}/logo/upload-url",
        json={"filename": "logo.png", "content_type": "image/png", "size_bytes": 128},
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert intent_resp.status_code == 201
    file_id = intent_resp.json()["file_id"]
    storage_key = intent_resp.json()["storage_key"]

    fake_storage.objects[("PUBLIC", storage_key)] = b"<svg>malicious</svg>"
    bad_confirm = await portal_client.post(
        f"/api/v1/admin/companies/{company_id}/logo/{file_id}/confirm",
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert bad_confirm.status_code == 422

    # Second upload with valid PNG magic bytes
    intent2 = await portal_client.post(
        f"/api/v1/admin/companies/{company_id}/logo/upload-url",
        json={"filename": "logo.png", "content_type": "image/png", "size_bytes": 32},
        headers={"Authorization": f"Bearer {super_token}"},
    )
    file_id2 = intent2.json()["file_id"]
    storage_key2 = intent2.json()["storage_key"]
    fake_storage.objects[("PUBLIC", storage_key2)] = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"

    good_confirm = await portal_client.post(
        f"/api/v1/admin/companies/{company_id}/logo/{file_id2}/confirm",
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert good_confirm.status_code == 200
    assert good_confirm.json()["logo_url"] == f"https://cdn.example.test/{storage_key2}"

    # Public company endpoint returns profile
    pub_resp = await portal_client.get(f"/api/v1/companies/{company_slug}")
    assert pub_resp.status_code == 200
    assert pub_resp.json()["name"] == "TechSphere Labs"
    assert pub_resp.json()["logo_url"] == f"https://cdn.example.test/{storage_key2}"


async def test_jobs_fts_lifecycle_bookmarks_and_cron(
    portal_client: AsyncClient,
    db_session: AsyncSession,
    redis_client: Redis,
    test_settings: Settings,
) -> None:
    await seed_super_admin(db_session, test_settings)
    await seed_skills(db_session)
    await seed_job_categories(db_session)
    await _create_verified_user(db_session, email="seeker@example.com")

    super_token = await _login(
        portal_client,
        test_settings.SEED_SUPER_ADMIN_EMAIL,
        test_settings.SEED_SUPER_ADMIN_PASSWORD,
    )
    seeker_token = await _login(portal_client, "seeker@example.com", "StrongPass123!")

    # Create company
    comp_resp = await portal_client.post(
        "/api/v1/admin/companies",
        json={"name": "Himalaya Cloud", "location": "Kathmandu"},
        headers={"Authorization": f"Bearer {super_token}"},
    )
    company_id = comp_resp.json()["id"]

    # Fetch categories & skills
    cats_resp = await portal_client.get("/api/v1/job-categories")
    assert cats_resp.status_code == 200
    eng_cat = next(c for c in cats_resp.json() if c["slug"] == "software-engineering")
    python_skill = (
        await db_session.execute(select(Skill).where(Skill.slug == "python"))
    ).scalar_one()

    # Create DRAFT job with XSS attempt
    draft_resp = await portal_client.post(
        "/api/v1/admin/jobs",
        json={
            "title": "Senior Python Backend Engineer",
            "company_id": company_id,
            "category_id": eng_cat["id"],
            "description_html": "<p>Build FastAPI microservices.</p><script>alert(1)</script>",
            "location": "Kathmandu",
            "work_mode": "HYBRID",
            "job_type": "FULL_TIME",
            "experience_level": "SENIOR",
            "salary_min": 150000,
            "salary_max": 220000,
            "is_salary_visible": True,
            "is_featured": True,
            "skill_ids": [str(python_skill.id)],
            "status": "DRAFT",
        },
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert draft_resp.status_code == 201, draft_resp.text
    job = draft_resp.json()
    job_id = job["id"]
    job_slug = job["slug"]
    assert "<script>" not in job["description_html"]
    assert "Python" in job["skills"]

    # Draft job is hidden from public
    assert (await portal_client.get(f"/api/v1/jobs/{job_slug}")).status_code == 404

    # Transition DRAFT -> PUBLISHED
    pub_resp = await portal_client.post(
        f"/api/v1/admin/jobs/{job_id}/transition",
        json={"status": "PUBLISHED"},
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert pub_resp.status_code == 200
    assert pub_resp.json()["status"] == "PUBLISHED"

    # FTS Search & faceted filter
    search_resp = await portal_client.get(
        "/api/v1/jobs",
        params={"q": "Python Backend", "work_mode": "HYBRID", "category": "software-engineering"},
    )
    assert search_resp.status_code == 200
    assert search_resp.json()["meta"]["total_items"] == 1
    assert search_resp.json()["items"][0]["slug"] == job_slug

    # View tracking (buffered in Redis, then flushed to PostgreSQL)
    view_resp = await portal_client.post(f"/api/v1/jobs/{job_slug}/view")
    assert view_resp.status_code == 204
    assert await redis_client.get(f"views:job:{job_id}") == "1"
    flushed = await flush_buffered_job_views(db_session, redis_client)
    assert flushed == 1
    detail_resp = await portal_client.get(
        f"/api/v1/jobs/{job_slug}",
        headers={"Authorization": f"Bearer {seeker_token}"},
    )
    assert detail_resp.status_code == 200
    assert detail_resp.json()["views_count"] == 1

    # Candidate bookmarks job
    save_resp = await portal_client.post(
        f"/api/v1/saved-jobs/{job_id}",
        headers={"Authorization": f"Bearer {seeker_token}"},
    )
    assert save_resp.status_code == 204

    saved_list = await portal_client.get(
        "/api/v1/saved-jobs",
        headers={"Authorization": f"Bearer {seeker_token}"},
    )
    assert saved_list.status_code == 200
    assert len(saved_list.json()["items"]) == 1

    # Detail shows is_saved=True for authenticated candidate
    detail_auth = await portal_client.get(
        f"/api/v1/jobs/{job_slug}",
        headers={"Authorization": f"Bearer {seeker_token}"},
    )
    assert detail_auth.json()["is_saved"] is True

    # Unsave
    del_save = await portal_client.delete(
        f"/api/v1/saved-jobs/{job_id}",
        headers={"Authorization": f"Bearer {seeker_token}"},
    )
    assert del_save.status_code == 204

    # Scheduled job + expiration cron
    future_pub = datetime.now(UTC) + timedelta(hours=2)
    sched_resp = await portal_client.post(
        "/api/v1/admin/jobs",
        json={
            "title": "DevOps Engineer",
            "company_id": company_id,
            "description_html": "<p>Manage Kubernetes clusters.</p>",
            "work_mode": "REMOTE",
            "job_type": "FULL_TIME",
            "experience_level": "MID",
            "status": "SCHEDULED",
            "published_at": future_pub.isoformat(),
        },
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert sched_resp.status_code == 201
    sched_id = sched_resp.json()["id"]

    # Set published job expires_at to 1 hour from now and run cron at +3 hours
    await portal_client.patch(
        f"/api/v1/admin/jobs/{job_id}",
        json={"expires_at": (datetime.now(UTC) + timedelta(hours=1)).isoformat()},
        headers={"Authorization": f"Bearer {super_token}"},
    )

    published_count, expired_count = await sync_scheduled_and_expired_jobs(
        db_session,
        now=datetime.now(UTC) + timedelta(hours=3),
    )
    assert published_count == 1
    assert expired_count == 1

    # Expired job still returns 200 OK for SEO preservation
    expired_detail = await portal_client.get(f"/api/v1/jobs/{job_slug}")
    assert expired_detail.status_code == 200
    assert expired_detail.json()["status"] == "EXPIRED"

    # Scheduled job is now PUBLISHED
    sched_detail = await portal_client.get(
        f"/api/v1/admin/jobs/{sched_id}",
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert sched_detail.json()["status"] == "PUBLISHED"

    # Audit logs recorded
    audits = (
        (
            await db_session.execute(
                select(AuditLog).where(AuditLog.resource_type.in_(["company", "job"]))
            )
        )
        .scalars()
        .all()
    )
    assert len(audits) >= 4
