from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.observability import init_sentry
from app.main import create_app
from app.seed import seed_super_admin


async def test_security_headers_present_on_api_responses(client: AsyncClient) -> None:
    response = await client.get("/health/live")
    assert response.status_code == 200
    assert response.headers.get("X-Content-Type-Options") == "nosniff"
    assert response.headers.get("X-Frame-Options") == "DENY"
    assert response.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    assert response.headers.get("Permissions-Policy") == "camera=(), microphone=(), geolocation=()"
    assert "default-src 'none'" in (response.headers.get("Content-Security-Policy") or "")
    # HSTS is disabled in test/dev unless explicitly enabled
    assert "Strict-Transport-Security" not in response.headers


async def test_hsts_enabled_when_configured(test_settings: Settings) -> None:
    prod_like = test_settings.model_copy(update={"ENABLE_HSTS": True})
    app = create_app(prod_like)
    from httpx import ASGITransport

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as ac:
        resp = await ac.get("/health/live")
    assert resp.status_code == 200
    assert resp.headers.get("Strict-Transport-Security") == "max-age=31536000; includeSubDomains"


def test_init_sentry_disabled_without_dsn(test_settings: Settings) -> None:
    assert init_sentry(test_settings) is False


async def test_admin_analytics_summary_rbac_and_shape(
    client: AsyncClient,
    db_session: AsyncSession,
    test_settings: Settings,
) -> None:
    # Unauthenticated
    unauth = await client.get("/api/v1/admin/analytics/summary")
    assert unauth.status_code == 401

    # Regular candidate user -> 403
    reg_resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "analytics-user@example.com",
            "full_name": "Regular Candidate",
            "password": "Password123!",
        },
    )
    assert reg_resp.status_code == 201
    user_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "analytics-user@example.com", "password": "Password123!"},
    )
    assert user_login.status_code == 200
    user_token = user_login.json()["access_token"]
    forbidden = await client.get(
        "/api/v1/admin/analytics/summary",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert forbidden.status_code == 403

    # SUPER_ADMIN -> 200 with full summary structure
    await seed_super_admin(db_session, test_settings)
    admin_login = await client.post(
        "/api/v1/auth/login",
        json={
            "email": test_settings.SEED_SUPER_ADMIN_EMAIL,
            "password": test_settings.SEED_SUPER_ADMIN_PASSWORD,
        },
    )
    assert admin_login.status_code == 200
    admin_token = admin_login.json()["access_token"]
    summary_resp = await client.get(
        "/api/v1/admin/analytics/summary",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert summary_resp.status_code == 200
    data = summary_resp.json()
    assert set(data.keys()) == {"jobs", "applications", "candidates", "courses", "commerce"}
    assert "published" in data["jobs"]
    assert "total_views" in data["jobs"]
    assert "by_status" in data["applications"]
    assert "outreach_consented" in data["candidates"]
    assert "active_enrollments" in data["courses"]
    assert "total_revenue_npr" in data["commerce"]
