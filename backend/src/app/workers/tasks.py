from typing import Any

import structlog

logger = structlog.get_logger(__name__)


async def ping(ctx: dict[str, Any]) -> str:
    """Smoke-test background task verifying ARQ worker execution."""
    logger.info("worker_ping_executed", job_id=ctx.get("job_id"))
    return "pong"
