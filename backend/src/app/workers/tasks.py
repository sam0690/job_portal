from datetime import UTC, datetime, timedelta
from typing import Any

import structlog
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.cache import evict_cache_group
from app.core.config import Settings, get_settings
from app.core.database import create_db_engine_and_sessionmaker
from app.core.redis import create_redis_client
from app.core.storage import BucketType, StorageService
from app.modules.documents.models import CandidateCV, FileRecord
from app.modules.jobs.service import flush_buffered_job_views, sync_scheduled_and_expired_jobs
from app.modules.notifications.service import send_smtp_email

logger = structlog.get_logger(__name__)


async def ping(ctx: dict[str, Any]) -> str:
    """Smoke-test background task verifying ARQ worker execution."""
    logger.info("worker_ping_executed", job_id=ctx.get("job_id"))
    return "pong"


async def send_email(
    ctx: dict[str, Any],
    *,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str,
) -> None:
    """Deliver a transactional email through SMTP with ARQ retry support."""
    settings: Settings = ctx.get("settings") or get_settings()
    await send_smtp_email(
        settings,
        to_email=to_email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
    )
    logger.info("worker_email_dispatched", job_id=ctx.get("job_id"), to_email=to_email)


async def delete_b2_object(
    ctx: dict[str, Any],
    *,
    bucket_type: str,
    storage_key: str,
) -> None:
    """Delete an object from Backblaze B2 storage."""
    settings: Settings = ctx.get("settings") or get_settings()
    storage: StorageService = ctx.get("storage") or StorageService(settings)
    if not settings.is_b2_configured and "storage" not in ctx:
        logger.warning("delete_b2_object_skipped_unconfigured", storage_key=storage_key)
        return
    resolved_bucket: BucketType = "PUBLIC" if bucket_type == "PUBLIC" else "PRIVATE"
    await storage.delete_object(bucket_type=resolved_bucket, storage_key=storage_key)
    logger.info("worker_b2_object_deleted", bucket_type=resolved_bucket, storage_key=storage_key)


async def cleanup_orphaned_files(ctx: dict[str, Any]) -> int:
    """Purge PENDING/FAILED files older than 24 hours from B2 and mark DELETED."""
    settings: Settings = ctx.get("settings") or get_settings()
    storage: StorageService = ctx.get("storage") or StorageService(settings)
    session_maker: async_sessionmaker[AsyncSession] | None = ctx.get("session_maker")
    owns_engine = False
    engine = None
    if session_maker is None:
        engine, session_maker = create_db_engine_and_sessionmaker(settings)
        owns_engine = True

    cutoff = datetime.now(UTC) - timedelta(hours=24)
    cleaned = 0
    try:
        async with session_maker() as db:
            stmt = select(FileRecord).where(
                FileRecord.upload_status.in_(["PENDING", "FAILED"]),
                FileRecord.created_at < cutoff,
            )
            stale_files = list((await db.execute(stmt)).scalars().all())
            now = datetime.now(UTC)
            for file_rec in stale_files:
                if settings.is_b2_configured or "storage" in ctx:
                    resolved_bucket: BucketType = (
                        "PUBLIC" if file_rec.bucket_type == "PUBLIC" else "PRIVATE"
                    )
                    try:
                        await storage.delete_object(
                            bucket_type=resolved_bucket,
                            storage_key=file_rec.storage_key,
                        )
                    except Exception as exc:  # pragma: no cover - defensive
                        logger.warning(
                            "cleanup_orphaned_b2_delete_failed",
                            file_id=str(file_rec.id),
                            error=str(exc),
                        )
                file_rec.upload_status = "DELETED"
                file_rec.deleted_at = now

                cv_stmt = select(CandidateCV).where(
                    CandidateCV.file_id == file_rec.id,
                    CandidateCV.deleted_at.is_(None),
                )
                cv = (await db.execute(cv_stmt)).scalar_one_or_none()
                if cv is not None:
                    cv.deleted_at = now
                    cv.is_default = False
                cleaned += 1

            if cleaned > 0:
                await db.commit()
    finally:
        if owns_engine and engine is not None:
            await engine.dispose()

    logger.info("cleanup_orphaned_files_complete", cleaned=cleaned)
    return cleaned


async def sync_job_lifecycles(ctx: dict[str, Any]) -> dict[str, int]:
    """Publish due SCHEDULED jobs and expire due PUBLISHED jobs."""
    settings: Settings = ctx.get("settings") or get_settings()
    session_maker: async_sessionmaker[AsyncSession] | None = ctx.get("session_maker")
    owns_engine = False
    engine = None
    if session_maker is None:
        engine, session_maker = create_db_engine_and_sessionmaker(settings)
        owns_engine = True

    try:
        async with session_maker() as db:
            published_count, expired_count = await sync_scheduled_and_expired_jobs(db)
    finally:
        if owns_engine and engine is not None:
            await engine.dispose()

    if published_count > 0 or expired_count > 0:
        redis: Redis | None = ctx.get("redis")
        owns_redis = False
        if redis is None:
            redis = create_redis_client(settings.REDIS_URL)
            owns_redis = True
        try:
            await evict_cache_group(redis, "jobs")
        finally:
            if owns_redis:
                await redis.aclose()

    logger.info(
        "sync_job_lifecycles_complete",
        published=published_count,
        expired=expired_count,
    )
    return {"published": published_count, "expired": expired_count}


async def flush_job_views(ctx: dict[str, Any]) -> int:
    """Flush buffered Redis job view counters to PostgreSQL."""
    settings: Settings = ctx.get("settings") or get_settings()
    session_maker: async_sessionmaker[AsyncSession] | None = ctx.get("session_maker")
    owns_engine = False
    engine = None
    if session_maker is None:
        engine, session_maker = create_db_engine_and_sessionmaker(settings)
        owns_engine = True

    redis: Redis | None = ctx.get("redis")
    owns_redis = False
    if redis is None:
        redis = create_redis_client(settings.REDIS_URL)
        owns_redis = True

    try:
        async with session_maker() as db:
            flushed = await flush_buffered_job_views(db, redis)
    finally:
        if owns_redis:
            await redis.aclose()
        if owns_engine and engine is not None:
            await engine.dispose()

    logger.info("flush_job_views_complete", flushed_jobs=flushed)
    return flushed
