from email.message import EmailMessage

import aiosmtplib
import structlog
from arq.connections import ArqRedis

from app.core.config import Settings

logger = structlog.get_logger(__name__)


async def enqueue_email(
    arq_pool: ArqRedis,
    *,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str,
) -> None:
    """Enqueue a transactional email job on the ARQ Redis queue."""
    await arq_pool.enqueue_job(
        "send_email",
        to_email=to_email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
    )
    logger.info("email_enqueued", to_email=to_email, subject=subject)


async def send_smtp_email(
    settings: Settings,
    *,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str,
) -> None:
    """Send a multipart plain-text + HTML email via configured SMTP server."""
    message = EmailMessage()
    message["From"] = settings.EMAIL_FROM
    message["To"] = to_email
    message["Subject"] = subject
    message.set_content(text_body)
    message.add_alternative(html_body, subtype="html")

    await aiosmtplib.send(
        message,
        hostname=settings.SMTP_HOST,
        port=settings.SMTP_PORT,
        username=settings.SMTP_USERNAME,
        password=settings.SMTP_PASSWORD,
        start_tls=settings.SMTP_USE_TLS,
        timeout=15.0,
    )
    logger.info("email_sent", to_email=to_email, subject=subject)
