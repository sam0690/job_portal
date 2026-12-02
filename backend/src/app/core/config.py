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
    SENTRY_DSN: str | None = None
    SENTRY_TRACES_SAMPLE_RATE: float = 0.1
    ENABLE_HSTS: bool = False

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

    B2_ENDPOINT_URL: str | None = None
    B2_REGION: str = "us-west-004"
    B2_KEY_ID: str | None = None
    B2_APPLICATION_KEY: str | None = None
    B2_PRIVATE_BUCKET: str = "portal-private"
    B2_PUBLIC_BUCKET: str = "portal-public"
    B2_PUBLIC_BASE_URL: str | None = None
    B2_PRESIGNED_PUT_EXPIRE_SECONDS: int = 300
    B2_PRESIGNED_GET_EXPIRE_SECONDS: int = 180
    CV_MAX_SIZE_BYTES: int = 5 * 1024 * 1024
    COMPANY_LOGO_MAX_SIZE_BYTES: int = 2 * 1024 * 1024
    COURSE_THUMBNAIL_MAX_SIZE_BYTES: int = 2 * 1024 * 1024
    COURSE_RESOURCE_MAX_SIZE_BYTES: int = 20 * 1024 * 1024
    PRIVACY_POLICY_VERSION: str = "2026-01"
    RECRUITMENT_CONSENT_VERSION: str = "2026-01"

    ESEWA_PRODUCT_CODE: str = "EPAYTEST"
    ESEWA_SECRET_KEY: str = "8gBm/:&EnhH.1/q"
    ESEWA_FORM_URL: str = "https://rc-epay.esewa.com.np/api/epay/main/v2/form"
    ESEWA_STATUS_URL: str = "https://rc-epay.esewa.com.np/api/epay/transaction/status/"

    KHALTI_SECRET_KEY: str = ""
    KHALTI_BASE_URL: str = "https://a.khalti.com/api/v2"

    MANUAL_BANK_NAME: str = "TechSphere Partner Bank"
    MANUAL_BANK_ACCOUNT_NAME: str = "TechSphere Nepal Pvt. Ltd."
    MANUAL_BANK_ACCOUNT_NUMBER: str = "0123456789012345"
    MANUAL_BANK_BRANCH: str = "Kathmandu Main"

    @property
    def is_b2_configured(self) -> bool:
        """Return whether Backblaze B2 S3 credentials and endpoint are configured."""
        return bool(self.B2_ENDPOINT_URL and self.B2_KEY_ID and self.B2_APPLICATION_KEY)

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
