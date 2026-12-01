from collections.abc import AsyncGenerator
from unittest.mock import AsyncMock

import pytest
from httpx import ASGITransport, AsyncClient
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import get_db
from app.core.exceptions import ConflictError
from app.core.redis import get_redis
from app.main import create_app


async def test_health_live(client: AsyncClient) -> None:
    response = await client.get("/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert "X-Request-ID" in response.headers


async def test_health_ready_ok(client: AsyncClient) -> None:
    response = await client.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "checks": {"database": "ok", "redis": "ok"},
    }


async def test_health_ready_degraded_when_redis_fails(
    test_settings: Settings,
    db_session: AsyncSession,
) -> None:
    app = create_app(test_settings)

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    failing_redis = AsyncMock(spec=Redis)
    failing_redis.ping.side_effect = ConnectionError("Redis unavailable")

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_redis] = lambda: failing_redis

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as degraded_client:
        response = await degraded_client.get("/health/ready")

    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "checks": {"database": "ok", "redis": "error"},
    }


async def test_not_found_returns_standard_error_envelope(client: AsyncClient) -> None:
    response = await client.get("/api/v1/does-not-exist", headers={"X-Request-ID": "req-123"})
    assert response.status_code == 404
    body = response.json()
    assert body == {
        "error": {
            "code": "NOT_FOUND",
            "message": "Not Found",
            "details": None,
            "request_id": "req-123",
        }
    }


async def test_app_error_handler_envelope(
    test_settings: Settings,
    db_session: AsyncSession,
    redis_client: Redis,
) -> None:
    app = create_app(test_settings)

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_redis] = lambda: redis_client

    @app.get("/_test/conflict")
    async def trigger_conflict() -> None:
        raise ConflictError("Duplicate entry", details={"field": "email"})

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as test_client:
        response = await test_client.get("/_test/conflict")

    assert response.status_code == 409
    payload = response.json()
    assert payload["error"]["code"] == "CONFLICT"
    assert payload["error"]["message"] == "Duplicate entry"
    assert payload["error"]["details"] == {"field": "email"}
    assert payload["error"]["request_id"] is not None


@pytest.mark.asyncio
async def test_postgres_extensions_installed(db_session: AsyncSession) -> None:
    result = await db_session.execute(
        text("SELECT extname FROM pg_extension WHERE extname IN ('citext', 'pg_trgm') ORDER BY 1")
    )
    extensions = [row[0] for row in result.fetchall()]
    assert extensions == ["citext", "pg_trgm"]
