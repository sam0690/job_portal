import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

import structlog
from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.core.cache import public_cache_middleware
from app.core.config import Settings, get_settings
from app.core.database import create_db_engine_and_sessionmaker, uuid7
from app.core.exceptions import register_exception_handlers
from app.core.health import router as health_router
from app.core.logging import configure_logging
from app.core.observability import init_sentry
from app.core.redis import create_arq_pool, create_redis_client
from app.core.security_headers import apply_security_headers
from app.modules.analytics.router import router as analytics_router
from app.modules.applications.router import router as applications_router
from app.modules.audit.router import router as audit_router
from app.modules.auth.router import router as auth_router
from app.modules.candidates.router import router as candidates_router
from app.modules.commerce.router import router as commerce_router
from app.modules.companies.router import router as companies_router
from app.modules.courses.router import router as courses_router
from app.modules.documents.router import router as documents_router
from app.modules.enrollments.router import router as enrollments_router
from app.modules.jobs.router import router as jobs_router
from app.modules.users.router import router as users_router

logger = structlog.get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Manage startup and shutdown of database, Redis, and ARQ pools."""
    settings: Settings = app.state.settings
    engine, session_maker = create_db_engine_and_sessionmaker(settings)
    redis_client = create_redis_client(settings.REDIS_URL)
    arq_pool = await create_arq_pool(settings.REDIS_URL)

    app.state.engine = engine
    app.state.session_maker = session_maker
    app.state.redis = redis_client
    app.state.arq_pool = arq_pool

    logger.info("application_startup", environment=settings.ENVIRONMENT)
    try:
        yield
    finally:
        await arq_pool.aclose()
        await redis_client.aclose()
        await engine.dispose()
        logger.info("application_shutdown")


def create_app(settings: Settings | None = None) -> FastAPI:
    """FastAPI application factory."""
    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings.ENVIRONMENT, resolved_settings.LOG_LEVEL)
    init_sentry(resolved_settings)

    app = FastAPI(
        title=resolved_settings.PROJECT_NAME,
        version=resolved_settings.VERSION,
        lifespan=lifespan,
        docs_url="/docs" if resolved_settings.ENVIRONMENT != "production" else None,
        redoc_url="/redoc" if resolved_settings.ENVIRONMENT != "production" else None,
        openapi_url="/openapi.json" if resolved_settings.ENVIRONMENT != "production" else None,
    )
    app.state.settings = resolved_settings

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def cache_middleware(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        return await public_cache_middleware(request, call_next)

    @app.middleware("http")
    async def request_context_middleware(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        request_id = request.headers.get("X-Request-ID") or str(uuid7())
        request.state.request_id = request_id
        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(
            request_id=request_id,
            method=request.method,
            path=request.url.path,
        )
        start = time.perf_counter()
        try:
            response = await call_next(request)
        finally:
            duration_ms = round((time.perf_counter() - start) * 1000, 2)
            if request.url.path != "/health/live":
                logger.info("http_request", duration_ms=duration_ms)
            structlog.contextvars.clear_contextvars()

        response.headers["X-Request-ID"] = request_id
        apply_security_headers(request, response, resolved_settings)
        return response

    register_exception_handlers(app)

    app.include_router(health_router)

    api_v1_router = APIRouter(prefix=resolved_settings.API_V1_PREFIX)
    api_v1_router.include_router(auth_router)
    api_v1_router.include_router(users_router)
    api_v1_router.include_router(audit_router)
    api_v1_router.include_router(candidates_router)
    api_v1_router.include_router(documents_router)
    api_v1_router.include_router(companies_router)
    api_v1_router.include_router(jobs_router)
    api_v1_router.include_router(applications_router)
    api_v1_router.include_router(courses_router)
    api_v1_router.include_router(enrollments_router)
    api_v1_router.include_router(commerce_router)
    api_v1_router.include_router(analytics_router)
    app.include_router(api_v1_router)

    return app


app = create_app()
