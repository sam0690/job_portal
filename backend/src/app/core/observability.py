import structlog

from app.core.config import Settings

logger = structlog.get_logger(__name__)


def init_sentry(settings: Settings) -> bool:
    """Initialize Sentry error & performance monitoring when SENTRY_DSN is set."""
    if not settings.SENTRY_DSN:
        return False

    import sentry_sdk
    from sentry_sdk.integrations.arq import ArqIntegration
    from sentry_sdk.integrations.fastapi import FastApiIntegration
    from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration

    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        environment=settings.ENVIRONMENT,
        release=f"job-portal@{settings.VERSION}",
        traces_sample_rate=settings.SENTRY_TRACES_SAMPLE_RATE,
        send_default_pii=False,
        integrations=[
            FastApiIntegration(transaction_style="endpoint"),
            SqlalchemyIntegration(),
            ArqIntegration(),
        ],
    )
    logger.info("sentry_initialized", environment=settings.ENVIRONMENT)
    return True
