import asyncio
from collections.abc import AsyncGenerator
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from alembic import command
from alembic.config import Config
from arq.connections import ArqRedis
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.redis import create_redis_client, get_arq_pool, get_redis
from app.main import create_app

BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session")
def test_settings() -> Settings:
    """Return Settings configured for the isolated test database and Redis DB 15."""
    base = get_settings()
    if base.TEST_DATABASE_URL == base.DATABASE_URL:
        raise RuntimeError("TEST_DATABASE_URL must differ from DATABASE_URL")
    return base.model_copy(
        update={
            "ENVIRONMENT": "test",
            "DATABASE_URL": base.TEST_DATABASE_URL,
            "REDIS_URL": base.TEST_REDIS_URL,
            "SEED_SUPER_ADMIN_EMAIL": "admin@techsphere.dev",
        }
    )


@pytest.fixture(scope="session")
async def db_engine(test_settings: Settings) -> AsyncGenerator[AsyncEngine, None]:
    """Run Alembic migrations once per test session and provide the AsyncEngine."""
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", test_settings.TEST_DATABASE_URL)

    await asyncio.to_thread(command.upgrade, alembic_cfg, "head")

    engine = create_async_engine(test_settings.TEST_DATABASE_URL, pool_pre_ping=True)
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest.fixture
async def db_session(db_engine: AsyncEngine) -> AsyncGenerator[AsyncSession, None]:
    """Provide a per-test AsyncSession isolated by a rolled-back SAVEPOINT transaction."""
    async with db_engine.connect() as conn:
        trans = await conn.begin()
        session = AsyncSession(
            bind=conn,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        )
        try:
            yield session
        finally:
            await session.close()
            await trans.rollback()


@pytest.fixture
async def redis_client(test_settings: Settings) -> AsyncGenerator[Redis, None]:
    """Provide an isolated Redis client on DB 15 flushed before and after each test."""
    client = create_redis_client(test_settings.TEST_REDIS_URL)
    await client.flushdb()
    try:
        yield client
    finally:
        await client.flushdb()
        await client.aclose()


@pytest.fixture
def arq_pool_mock() -> AsyncMock:
    """Provide a mock ARQ Redis pool capturing enqueued background jobs."""
    mock = AsyncMock(spec=ArqRedis)
    mock.enqueue_job = AsyncMock(return_value=None)
    return mock


@pytest.fixture
async def client(
    test_settings: Settings,
    db_session: AsyncSession,
    redis_client: Redis,
    arq_pool_mock: AsyncMock,
) -> AsyncGenerator[AsyncClient, None]:
    """Provide an httpx.AsyncClient wired to test DB, Redis, and ARQ overrides."""
    app = create_app(test_settings)

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    def override_get_redis() -> Redis:
        return redis_client

    def override_get_arq_pool() -> AsyncMock:
        return arq_pool_mock

    app.state.redis = redis_client
    app.state.arq_pool = arq_pool_mock

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_redis] = override_get_redis
    app.dependency_overrides[get_arq_pool] = override_get_arq_pool

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as async_client:
        yield async_client
