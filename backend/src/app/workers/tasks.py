from typing import Any

import structlog

from app.core.config import Settings, get_settings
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
