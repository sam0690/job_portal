from typing import Any

import structlog
from arq import cron
from arq.connections import RedisSettings

from app.core.config import get_settings
from app.core.database import create_db_engine_and_sessionmaker
from app.core.logging import configure_logging
from app.core.observability import init_sentry
from app.core.redis import create_redis_client
from app.workers.tasks import (
    cleanup_orphaned_files,
    delete_b2_object,
    flush_job_views,
    ping,
    send_email,
    sync_job_lifecycles,
)

logger = structlog.get_logger(__name__)


async def on_startup(ctx: dict[str, Any]) -> None:
    """Initialize worker logging and shared resources."""
    settings = get_settings()
    configure_logging(settings.ENVIRONMENT, settings.LOG_LEVEL)
    init_sentry(settings)
    engine, session_maker = create_db_engine_and_sessionmaker(settings)
    redis_client = create_redis_client(settings.REDIS_URL)
    ctx["settings"] = settings
    ctx["engine"] = engine
    ctx["session_maker"] = session_maker
    ctx["redis"] = redis_client
    logger.info("arq_worker_started", environment=settings.ENVIRONMENT)


async def on_shutdown(ctx: dict[str, Any]) -> None:
    """Clean up worker resources on shutdown."""
    redis_client = ctx.get("redis")
    if redis_client is not None:
        await redis_client.aclose()
    engine = ctx.get("engine")
    if engine is not None:
        await engine.dispose()
    logger.info("arq_worker_stopped")


class WorkerSettings:
    """ARQ WorkerSettings entrypoint (`arq app.workers.main.WorkerSettings`)."""

    functions = [
        ping,
        send_email,
        delete_b2_object,
        cleanup_orphaned_files,
        sync_job_lifecycles,
        flush_job_views,
    ]
    cron_jobs = [
        cron(cleanup_orphaned_files, hour=3, minute=0),
        cron(
            sync_job_lifecycles,
            minute={0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55},
        ),
        cron(
            flush_job_views,
            minute=set(range(0, 60, 2)),
        ),
    ]
    max_tries = 5
    on_startup = on_startup
    on_shutdown = on_shutdown
    redis_settings = RedisSettings.from_dsn(get_settings().REDIS_URL)
