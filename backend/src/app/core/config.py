from functools import lru_cache
from typing import Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEV_DEFAULT_JWT_SECRET = "dev-only-insecure-jwt-secret-change-before-production-0001"


class Settings(BaseSettings):
    """Typed application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ENVIRONMENT: Literal["development", "test", "staging", "production"] = "development"
    PROJECT_NAME: str = "Job & Course Portal"
    VERSION: str = "0.1.0"
    API_V1_PREFIX: str = "/api/v1"
    LOG_LEVEL: str = "INFO"

    DATABASE_URL: str = "postgresql+asyncpg://portal:portal_dev_password@localhost:5432/job_portal"
    TEST_DATABASE_URL: str = (
        "postgresql+asyncpg://portal:portal_dev_password@localhost:5432/job_portal_test"
    )
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20
    DB_ECHO: bool = False

    REDIS_URL: str = "redis://localhost:6379/0"
    TEST_REDIS_URL: str = "redis://localhost:6379/15"

    CORS_ORIGINS: list[str] = ["http://localhost:3000"]
    FRONTEND_URL: str = "http://localhost:3000"

    JWT_SECRET_KEY: str = _DEV_DEFAULT_JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    USER_REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    ADMIN_REFRESH_TOKEN_EXPIRE_HOURS: int = 24
    EMAIL_VERIFY_TOKEN_EXPIRE_HOURS: int = 24
    PASSWORD_RESET_TOKEN_EXPIRE_MINUTES: int = 60

    REFRESH_COOKIE_NAME: str = "refresh_token"
    COOKIE_SECURE: bool | None = None

    SMTP_HOST: str = "localhost"
    SMTP_PORT: int = 1025
    SMTP_USERNAME: str | None = None
    SMTP_PASSWORD: str | None = None
    SMTP_USE_TLS: bool = False
    EMAIL_FROM: str = "noreply@portal.local"

    SEED_SUPER_ADMIN_EMAIL: str = "admin@techsphere.dev"
    SEED_SUPER_ADMIN_PASSWORD: str = "SuperAdmin123!"
    SEED_SUPER_ADMIN_NAME: str = "Platform Super Admin"

    @property
    def is_cookie_secure(self) -> bool:
        """Return whether auth cookies must carry the Secure attribute."""
        if self.COOKIE_SECURE is not None:
            return self.COOKIE_SECURE
        return self.ENVIRONMENT in {"staging", "production"}

    @field_validator("DATABASE_URL", "TEST_DATABASE_URL")
    @classmethod
    def validate_asyncpg_url(cls, value: str) -> str:
        if not value.startswith("postgresql+asyncpg://"):
            raise ValueError("Database URL must use the 'postgresql+asyncpg://' driver")
        return value

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        if self.ENVIRONMENT in {"staging", "production"} and (
            self.JWT_SECRET_KEY == _DEV_DEFAULT_JWT_SECRET or len(self.JWT_SECRET_KEY) < 32
        ):
            raise ValueError(
                "JWT_SECRET_KEY must be explicitly configured (>= 32 chars) in staging/production"
            )
        return self


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
