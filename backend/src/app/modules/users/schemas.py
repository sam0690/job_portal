from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.security import validate_password_strength
from app.modules.users.permissions import ALL_PERMISSIONS


def _validate_permissions_list(permissions: list[str]) -> list[str]:
    deduped = list(dict.fromkeys(p.strip() for p in permissions if p.strip()))
    unknown = sorted(set(deduped) - ALL_PERMISSIONS)
    if unknown:
        raise ValueError(f"Unknown permissions: {', '.join(unknown)}")
    return deduped


class UserPublicResponse(BaseModel):
    """Serialized authenticated user summary returned by auth endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    full_name: str
    phone: str | None
    role: str
    is_active: bool
    email_verified_at: datetime | None
    permissions: list[str] = Field(default_factory=list)


class AdminStaffResponse(BaseModel):
    """Serialized internal staff user record returned to SUPER_ADMIN."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    full_name: str
    phone: str | None
    role: str
    is_active: bool
    email_verified_at: datetime | None
    last_login_at: datetime | None
    created_at: datetime
    permissions: list[str] = Field(default_factory=list)


class CreateStaffRequest(BaseModel):
    """Payload for SUPER_ADMIN creating an internal ADMIN staff account."""

    email: EmailStr
    full_name: str = Field(min_length=2, max_length=150)
    phone: str | None = Field(default=None, max_length=30)
    password: str = Field(min_length=10, max_length=128)
    permissions: list[str] = Field(default_factory=list)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)

    @field_validator("permissions")
    @classmethod
    def check_permissions(cls, value: list[str]) -> list[str]:
        return _validate_permissions_list(value)


class UpdateStaffPermissionsRequest(BaseModel):
    """Payload replacing the permission set of an ADMIN user."""

    permissions: list[str] = Field(default_factory=list)

    @field_validator("permissions")
    @classmethod
    def check_permissions(cls, value: list[str]) -> list[str]:
        return _validate_permissions_list(value)


class UpdateStaffStatusRequest(BaseModel):
    """Payload toggling an ADMIN user's active status."""

    is_active: bool
