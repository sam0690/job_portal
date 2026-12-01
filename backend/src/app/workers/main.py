from typing import Any

import structlog
from arq.connections import RedisSettings

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.workers.tasks import ping, send_email

logger = structlog.get_logger(__name__)


async def on_startup(ctx: dict[str, Any]) -> None:
    """Initialize worker logging and shared resources."""
    settings = get_settings()
    configure_logging(settings.ENVIRONMENT, settings.LOG_LEVEL)
    ctx["settings"] = settings
    logger.info("arq_worker_started", environment=settings.ENVIRONMENT)


async def on_shutdown(ctx: dict[str, Any]) -> None:
    """Clean up worker resources on shutdown."""
    logger.info("arq_worker_stopped")


class WorkerSettings:
    """ARQ WorkerSettings entrypoint (`arq app.workers.main.WorkerSettings`)."""

    functions = [ping, send_email]
    max_tries = 5
    on_startup = on_startup
    on_shutdown = on_shutdown
    redis_settings = RedisSettings.from_dsn(get_settings().REDIS_URL)
