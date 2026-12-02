from unittest.mock import AsyncMock

import pytest
from httpx import AsyncClient
from redis.asyncio import Redis
from redis.exceptions import ConnectionError as RedisConnectionError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from tests.integration.test_companies_and_jobs import (
    _create_verified_user,
    _login,
    seed_job_categories,
    seed_skills,
    seed_super_admin,
)

from app.core.config import Settings
from app.modules.candidates.models import Skill
from app.modules.commerce.service import _webhook_idempotency_lock
from app.modules.jobs.models import Job, JobDailyStat
from app.modules.jobs.service import flush_buffered_job_views


async def test_public_cache_hit_miss_eviction_and_pii_bypass(
    client: AsyncClient,
    db_session: AsyncSession,
    redis_client: Redis,
    test_settings: Settings,
) -> None:
    """Public endpoints cache with MISS->HIT, evict on admin mutations, and bypass on auth."""
    await seed_super_admin(db_session, test_settings)
    await seed_skills(db_session)
    await seed_job_categories(db_session)
    await _create_verified_user(db_session, email="cache-seeker@example.com")

    super_token = await _login(
        client,
        test_settings.SEED_SUPER_ADMIN_EMAIL,
        test_settings.SEED_SUPER_ADMIN_PASSWORD,
    )
    seeker_token = await _login(client, "cache-seeker@example.com", "StrongPass123!")

    # First unauthenticated GET -> MISS, second -> HIT
    r1 = await client.get("/api/v1/job-categories")
    assert r1.status_code == 200
    assert r1.headers.get("X-Redis-Cache") == "MISS"

    r2 = await client.get("/api/v1/job-categories")
    assert r2.status_code == 200
    assert r2.headers.get("X-Redis-Cache") == "HIT"

    # Authenticated / PII requests must bypass cache
    saved = await client.get(
        "/api/v1/saved-jobs",
        headers={"Authorization": f"Bearer {seeker_token}"},
    )
    assert saved.status_code == 200
    assert saved.headers.get("X-Redis-Cache") == "BYPASS"

    # Create company + job -> warm /jobs cache -> admin mutation evicts "jobs" cache
    comp = await client.post(
        "/api/v1/admin/companies",
        json={"name": "Cache Test Co", "location": "Kathmandu"},
        headers={"Authorization": f"Bearer {super_token}"},
    )
    company_id = comp.json()["id"]
    eng_cat = next(c for c in r1.json() if c["slug"] == "software-engineering")
    python_skill = (
        await db_session.execute(select(Skill).where(Skill.slug == "python"))
    ).scalar_one()

    jobs_miss = await client.get("/api/v1/jobs")
    assert jobs_miss.status_code == 200
    assert jobs_miss.headers.get("X-Redis-Cache") == "MISS"

    jobs_hit = await client.get("/api/v1/jobs")
    assert jobs_hit.status_code == 200
    assert jobs_hit.headers.get("X-Redis-Cache") == "HIT"

    created = await client.post(
        "/api/v1/admin/jobs",
        json={
            "title": "Cached Backend Engineer",
            "company_id": company_id,
            "category_id": eng_cat["id"],
            "description_html": "<p>Test</p>",
            "location": "Kathmandu",
            "work_mode": "REMOTE",
            "job_type": "FULL_TIME",
            "experience_level": "MID",
            "skill_ids": [str(python_skill.id)],
            "status": "DRAFT",
        },
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert created.status_code == 201, created.text
    pub_resp = await client.post(
        f"/api/v1/admin/jobs/{created.json()['id']}/transition",
        json={"status": "PUBLISHED"},
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert pub_resp.status_code == 200

    # Cache must have been evicted by admin mutation
    jobs_after = await client.get("/api/v1/jobs")
    assert jobs_after.status_code == 200
    assert jobs_after.headers.get("X-Redis-Cache") == "MISS"
    assert jobs_after.json()["meta"]["total_items"] == 1
    assert await redis_client.keys("cache:jobs:*")


async def test_stacked_rate_limit_blocks_burst_with_429(
    client: AsyncClient,
) -> None:
    """Stacked rate limiter enforces burst window and returns 429 with Retry-After."""
    for _ in range(5):
        resp = await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "nobody@example.com"},
        )
        assert resp.status_code == 200

    blocked = await client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "nobody@example.com"},
    )
    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) >= 1


async def test_view_count_write_behind_and_flush(
    client: AsyncClient,
    db_session: AsyncSession,
    redis_client: Redis,
    test_settings: Settings,
) -> None:
    """Job views buffer in Redis INCR and flush atomically to PostgreSQL."""
    await seed_super_admin(db_session, test_settings)
    await seed_skills(db_session)
    await seed_job_categories(db_session)
    super_token = await _login(
        client,
        test_settings.SEED_SUPER_ADMIN_EMAIL,
        test_settings.SEED_SUPER_ADMIN_PASSWORD,
    )
    comp = await client.post(
        "/api/v1/admin/companies",
        json={"name": "View Buffer Co", "location": "Kathmandu"},
        headers={"Authorization": f"Bearer {super_token}"},
    )
    cats = (await client.get("/api/v1/job-categories")).json()
    eng_cat = next(c for c in cats if c["slug"] == "software-engineering")
    python_skill = (
        await db_session.execute(select(Skill).where(Skill.slug == "python"))
    ).scalar_one()

    job_resp = await client.post(
        "/api/v1/admin/jobs",
        json={
            "title": "Buffered Views Role",
            "company_id": comp.json()["id"],
            "category_id": eng_cat["id"],
            "description_html": "<p>Test</p>",
            "location": "Remote",
            "work_mode": "REMOTE",
            "job_type": "FULL_TIME",
            "experience_level": "ENTRY",
            "skill_ids": [str(python_skill.id)],
            "status": "DRAFT",
        },
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert job_resp.status_code == 201, job_resp.text
    job_id = job_resp.json()["id"]
    job_slug = job_resp.json()["slug"]
    pub_resp = await client.post(
        f"/api/v1/admin/jobs/{job_id}/transition",
        json={"status": "PUBLISHED"},
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert pub_resp.status_code == 200

    for _ in range(3):
        v = await client.post(f"/api/v1/jobs/{job_slug}/view")
        assert v.status_code == 204

    assert await redis_client.get(f"views:job:{job_id}") == "3"
    assert await redis_client.get(f"views:job_unique:{job_id}") == "1"

    flushed = await flush_buffered_job_views(db_session, redis_client)
    assert flushed == 1
    assert await redis_client.get(f"views:job:{job_id}") is None

    db_job = (await db_session.execute(select(Job).where(Job.slug == job_slug))).scalar_one()
    assert db_job.views_count == 3
    daily = (
        await db_session.execute(select(JobDailyStat).where(JobDailyStat.job_id == db_job.id))
    ).scalar_one()
    assert daily.views_count == 3
    assert daily.unique_views_count == 1


async def test_webhook_idempotency_lock_serializes_and_fails_open(
    redis_client: Redis,
) -> None:
    """lock:webhook:* blocks concurrent execution, releases cleanly, and fails open."""
    from uuid import uuid4

    from app.core.exceptions import ConflictError

    order_id = uuid4()
    async with _webhook_idempotency_lock(redis_client, provider="esewa", order_id=order_id):
        assert await redis_client.get(f"lock:webhook:esewa:{order_id}") == "1"
        with pytest.raises(ConflictError):
            async with _webhook_idempotency_lock(
                redis_client, provider="esewa", order_id=order_id
            ):
                pass

    assert await redis_client.get(f"lock:webhook:esewa:{order_id}") is None

    # Fail-open when Redis raises ConnectionError
    broken_redis = AsyncMock(spec=Redis)
    broken_redis.set = AsyncMock(side_effect=RedisConnectionError("redis down"))
    async with _webhook_idempotency_lock(broken_redis, provider="khalti", order_id=order_id):
        entered = True
    assert entered is True


async def test_fail_open_on_redis_outage(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Public reads and rate-limited routes continue working when Redis is down."""
    await seed_job_categories(db_session)
    broken_redis = AsyncMock(spec=Redis)
    broken_redis.get = AsyncMock(side_effect=RedisConnectionError("down"))
    broken_redis.set = AsyncMock(side_effect=RedisConnectionError("down"))
    broken_redis.eval = AsyncMock(side_effect=RedisConnectionError("down"))
    broken_redis.pipeline = lambda: (_ for _ in ()).throw(RedisConnectionError("down"))

    # Swap app.state.redis and get_redis override with broken client
    from app.core.redis import get_redis

    client._transport.app.state.redis = broken_redis  # type: ignore[attr-defined]
    client._transport.app.dependency_overrides[get_redis] = lambda: broken_redis  # type: ignore[attr-defined]

    resp = await client.get("/api/v1/job-categories")
    assert resp.status_code == 200

    rl_resp = await client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "failopen@example.com"},
    )
    assert rl_resp.status_code == 200
