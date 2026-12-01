from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import NotFoundError
from app.core.security import hash_password
from app.core.storage import BucketType, StoredObjectMetadata, get_storage_service
from app.modules.audit.models import AuditLog
from app.modules.users.models import User, UserPermission
from app.modules.users.permissions import Permission, UserRole
from app.seed import seed_super_admin


class InMemoryCourseStorage:
    """In-memory mock of Backblaze B2 StorageService for course tests."""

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
        content_type: str = "application/pdf",
        expires_in: int | None = None,
    ) -> str:
        return f"https://b2.example.test/download/{bucket_type}/{storage_key}?name={filename}"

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
            content_type="application/octet-stream",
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
        if byte_range == "bytes=0-11":
            return data[:12]
        return data


async def _login(client: AsyncClient, email: str, password: str) -> str:
    res = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return str(res.json()["access_token"])


async def _create_user(
    db: AsyncSession,
    *,
    email: str,
    role: UserRole = UserRole.USER,
    permissions: list[Permission] | None = None,
) -> User:
    from datetime import UTC, datetime

    user = User(
        email=email,
        password_hash=hash_password("StrongPass123!"),
        full_name="Test User",
        role=role.value,
        is_active=True,
        email_verified_at=datetime.now(UTC),
    )
    db.add(user)
    await db.flush()
    for perm in permissions or []:
        db.add(UserPermission(user_id=user.id, permission=perm.value, granted_by=user.id))
    await db.commit()
    return user


@pytest.mark.asyncio
async def test_courses_rbac_and_curriculum_builder(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    """Admins with courses:write can build courses, thumbnails, modules, lessons, and PDFs."""
    storage = InMemoryCourseStorage()
    client._transport.app.dependency_overrides[get_storage_service] = lambda: storage  # type: ignore[attr-defined]
    try:
        await seed_super_admin(db_session, test_settings)
        await _create_user(db_session, email="student@example.com", role=UserRole.USER)
        await _create_user(
            db_session,
            email="jobs-admin@example.com",
            role=UserRole.ADMIN,
            permissions=[Permission.JOBS_WRITE],
        )

        admin_token = await _login(
            client, test_settings.SEED_SUPER_ADMIN_EMAIL, test_settings.SEED_SUPER_ADMIN_PASSWORD
        )
        student_token = await _login(client, "student@example.com", "StrongPass123!")
        jobs_admin_token = await _login(client, "jobs-admin@example.com", "StrongPass123!")

        # Standard user and admin without courses:write are blocked
        for token in (student_token, jobs_admin_token):
            denied = await client.post(
                "/api/v1/admin/courses",
                headers={"Authorization": f"Bearer {token}"},
                json={"title": "Blocked Course", "instructor_name": "Nobody"},
            )
            assert denied.status_code == 403

        # Create course with XSS payload to verify sanitization
        create_res = await client.post(
            "/api/v1/admin/courses",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "title": "Async FastAPI Mastery",
                "subtitle": "Build production APIs",
                "category": "Backend",
                "level": "INTERMEDIATE",
                "instructor_name": "Sita Gurung",
                "description_html": "<p>Learn FastAPI</p><script>alert(1)</script>",
                "is_free": True,
                "price_npr": "0.00",
            },
        )
        assert create_res.status_code == 201, create_res.text
        course = create_res.json()
        course_id = course["id"]
        assert "<script>" not in course["description_html"]
        assert course["is_published"] is False

        # Draft course is not visible on public endpoints
        assert (await client.get(f"/api/v1/courses/{course['slug']}")).status_code == 404

        # Upload & confirm thumbnail (reject spoofed bytes, accept valid PNG)
        thumb_intent = await client.post(
            f"/api/v1/admin/courses/{course_id}/thumbnail/upload-url",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"filename": "thumb.png", "content_type": "image/png", "size_bytes": 16},
        )
        assert thumb_intent.status_code == 200
        thumb_data = thumb_intent.json()
        storage.objects[("PUBLIC", thumb_data["storage_key"])] = b"NOT_A_PNG_BYTES!"
        bad_confirm = await client.post(
            f"/api/v1/admin/courses/{course_id}/thumbnail/confirm",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"file_id": thumb_data["file_id"]},
        )
        assert bad_confirm.status_code == 422

        thumb_intent_2 = await client.post(
            f"/api/v1/admin/courses/{course_id}/thumbnail/upload-url",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"filename": "thumb.png", "content_type": "image/png", "size_bytes": 16},
        )
        thumb_data_2 = thumb_intent_2.json()
        storage.objects[("PUBLIC", thumb_data_2["storage_key"])] = (
            b"\x89PNG\r\n\x1a\n" + b"\x00" * 8
        )
        good_confirm = await client.post(
            f"/api/v1/admin/courses/{course_id}/thumbnail/confirm",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"file_id": thumb_data_2["file_id"]},
        )
        assert good_confirm.status_code == 200
        assert good_confirm.json()["thumbnail_url"] is not None

        # Add module and 2 lessons (1 preview, 1 gated)
        mod_res = await client.post(
            f"/api/v1/admin/courses/{course_id}/modules",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"title": "Module 1: Core Concepts", "sort_order": 0},
        )
        assert mod_res.status_code == 201
        module_id = mod_res.json()["modules"][0]["id"]

        l1_res = await client.post(
            f"/api/v1/admin/courses/{course_id}/modules/{module_id}/lessons",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "title": "Introduction",
                "content_html": "<p>Preview lesson body</p>",
                "duration_minutes": 5,
                "is_preview": True,
                "sort_order": 0,
            },
        )
        assert l1_res.status_code == 201
        l2_res = await client.post(
            f"/api/v1/admin/courses/{course_id}/modules/{module_id}/lessons",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "title": "Deep Dive",
                "content_html": "<p>Gated lesson body</p>",
                "duration_minutes": 15,
                "is_preview": False,
                "sort_order": 1,
            },
        )
        assert l2_res.status_code == 201
        lesson_2_id = l2_res.json()["modules"][0]["lessons"][1]["id"]

        # Upload & attach private PDF resource to lesson 2
        res_intent = await client.post(
            f"/api/v1/admin/courses/{course_id}/lessons/{lesson_2_id}/resources/upload-url",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "filename": "cheatsheet.pdf",
                "content_type": "application/pdf",
                "size_bytes": 12,
            },
        )
        assert res_intent.status_code == 200
        res_intent_data = res_intent.json()
        storage.objects[("PRIVATE", res_intent_data["storage_key"])] = b"%PDF-1.7\n1 0"
        res_confirm = await client.post(
            f"/api/v1/admin/courses/{course_id}/lessons/{lesson_2_id}/resources/confirm",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "file_id": res_intent_data["file_id"],
                "title": "FastAPI Cheatsheet",
                "sort_order": 0,
            },
        )
        assert res_confirm.status_code == 200
        assert len(res_confirm.json()["modules"][0]["lessons"][1]["resources"]) == 1

        # Publish course
        pub_res = await client.patch(
            f"/api/v1/admin/courses/{course_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"is_published": True},
        )
        assert pub_res.status_code == 200
        assert pub_res.json()["is_published"] is True

        # Audit logs recorded
        audit_count = len(
            (await db_session.execute(select(AuditLog).where(AuditLog.action.like("course.%"))))
            .scalars()
            .all()
        )
        assert audit_count >= 5
    finally:
        client._transport.app.dependency_overrides.pop(get_storage_service, None)  # type: ignore[attr-defined]


@pytest.mark.asyncio
async def test_enrollment_access_control_and_progress(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
    arq_pool_mock: Any,
) -> None:
    """Enforce 403 on gated lessons/PDFs for non-enrolled users and track progress."""
    storage = InMemoryCourseStorage()
    app_ref: Any = client._transport.app  # type: ignore[attr-defined]
    app_ref.dependency_overrides[get_storage_service] = lambda: storage

    try:
        await seed_super_admin(db_session, test_settings)
        await _create_user(db_session, email="learner@example.com", role=UserRole.USER)
        admin_token = await _login(
            client, test_settings.SEED_SUPER_ADMIN_EMAIL, test_settings.SEED_SUPER_ADMIN_PASSWORD
        )
        learner_token = await _login(client, "learner@example.com", "StrongPass123!")

        # Create & publish a free course with 2 lessons + 1 resource, and a paid course
        free_res = await client.post(
            "/api/v1/admin/courses",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "title": "PostgreSQL Indexing",
                "instructor_name": "Bikash Adhikari",
                "is_free": True,
                "price_npr": "0.00",
            },
        )
        free_course = free_res.json()
        free_id = free_course["id"]
        free_slug = free_course["slug"]

        paid_res = await client.post(
            "/api/v1/admin/courses",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "title": "Distributed Systems Paid",
                "instructor_name": "Bikash Adhikari",
                "is_free": False,
                "price_npr": "2500.00",
            },
        )
        paid_id = paid_res.json()["id"]
        await client.patch(
            f"/api/v1/admin/courses/{paid_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"is_published": True},
        )

        mod = (
            await client.post(
                f"/api/v1/admin/courses/{free_id}/modules",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={"title": "B-Tree & GIN", "sort_order": 0},
            )
        ).json()["modules"][0]
        l1 = (
            await client.post(
                f"/api/v1/admin/courses/{free_id}/modules/{mod['id']}/lessons",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={
                    "title": "Preview Intro",
                    "content_html": "<p>Free preview</p>",
                    "is_preview": True,
                    "sort_order": 0,
                },
            )
        ).json()["modules"][0]["lessons"][0]
        l2 = (
            await client.post(
                f"/api/v1/admin/courses/{free_id}/modules/{mod['id']}/lessons",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={
                    "title": "GIN Internals",
                    "content_html": "<p>Members only</p>",
                    "is_preview": False,
                    "sort_order": 1,
                },
            )
        ).json()["modules"][0]["lessons"][1]

        intent = (
            await client.post(
                f"/api/v1/admin/courses/{free_id}/lessons/{l2['id']}/resources/upload-url",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={"filename": "gin.pdf", "content_type": "application/pdf", "size_bytes": 10},
            )
        ).json()
        storage.objects[("PRIVATE", intent["storage_key"])] = b"%PDF-1.7\nx"
        confirmed = (
            await client.post(
                f"/api/v1/admin/courses/{free_id}/lessons/{l2['id']}/resources/confirm",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={"file_id": intent["file_id"], "title": "GIN Guide", "sort_order": 0},
            )
        ).json()
        resource_id = confirmed["modules"][0]["lessons"][1]["resources"][0]["id"]

        await client.patch(
            f"/api/v1/admin/courses/{free_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"is_published": True},
        )

        # Public catalog search & tier filter
        cat_free = await client.get("/api/v1/courses?is_free=true&q=PostgreSQL")
        assert cat_free.status_code == 200
        assert cat_free.json()["meta"]["total_items"] == 1

        # Anonymous / non-enrolled can view preview lesson, blocked on non-preview & PDF
        assert (
            await client.get(f"/api/v1/courses/{free_slug}/lessons/{l1['id']}")
        ).status_code == 200
        assert (
            await client.get(
                f"/api/v1/courses/{free_slug}/lessons/{l2['id']}",
                headers={"Authorization": f"Bearer {learner_token}"},
            )
        ).status_code == 403
        assert (
            await client.get(
                f"/api/v1/courses/{free_id}/resources/{resource_id}/download-url",
                headers={"Authorization": f"Bearer {learner_token}"},
            )
        ).status_code == 403

        # Paid course direct free enrollment rejected
        paid_enroll = await client.post(
            f"/api/v1/courses/{paid_id}/enroll",
            headers={"Authorization": f"Bearer {learner_token}"},
        )
        assert paid_enroll.status_code == 422

        # Free enrollment succeeds & sends confirmation email
        enroll_res = await client.post(
            f"/api/v1/courses/{free_id}/enroll",
            headers={"Authorization": f"Bearer {learner_token}"},
        )
        assert enroll_res.status_code == 201, enroll_res.text
        assert enroll_res.json()["progress_percent"] == 0
        assert arq_pool_mock.enqueue_job.await_count == 1

        # Duplicate enrollment rejected with 409
        dup_res = await client.post(
            f"/api/v1/courses/{free_id}/enroll",
            headers={"Authorization": f"Bearer {learner_token}"},
        )
        assert dup_res.status_code == 409

        # Enrolled student can now read gated lesson and download private PDF
        l2_read = await client.get(
            f"/api/v1/courses/{free_slug}/lessons/{l2['id']}",
            headers={"Authorization": f"Bearer {learner_token}"},
        )
        assert l2_read.status_code == 200
        assert "Members only" in l2_read.json()["content_html"]

        dl_res = await client.get(
            f"/api/v1/courses/{free_id}/resources/{resource_id}/download-url",
            headers={"Authorization": f"Bearer {learner_token}"},
        )
        assert dl_res.status_code == 200
        assert dl_res.json()["filename"] == "gin.pdf"

        # Mark lessons complete -> 50% -> 100%, then unmark -> 50%
        p1 = await client.post(
            f"/api/v1/enrollments/me/courses/{free_id}/lessons/{l1['id']}/complete",
            headers={"Authorization": f"Bearer {learner_token}"},
        )
        assert p1.status_code == 200
        assert p1.json()["progress_percent"] == 50
        assert p1.json()["completed_at"] is None

        p2 = await client.post(
            f"/api/v1/enrollments/me/courses/{free_id}/lessons/{l2['id']}/complete",
            headers={"Authorization": f"Bearer {learner_token}"},
        )
        assert p2.status_code == 200
        assert p2.json()["progress_percent"] == 100
        assert p2.json()["completed_at"] is not None

        p3 = await client.delete(
            f"/api/v1/enrollments/me/courses/{free_id}/lessons/{l1['id']}/complete",
            headers={"Authorization": f"Bearer {learner_token}"},
        )
        assert p3.status_code == 200
        assert p3.json()["progress_percent"] == 50
        assert p3.json()["completed_at"] is None

        # Learning bootstrap endpoint returns curriculum + completed IDs
        learn_res = await client.get(
            f"/api/v1/enrollments/me/courses/{free_slug}",
            headers={"Authorization": f"Bearer {learner_token}"},
        )
        assert learn_res.status_code == 200
        assert learn_res.json()["completed_lesson_ids"] == [l2["id"]]
    finally:
        app_ref.dependency_overrides.pop(get_storage_service, None)
