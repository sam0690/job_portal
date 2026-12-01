from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import get_db
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.modules.users.models import User
from app.modules.users.permissions import UserRole
from app.modules.users.service import get_user_by_id, get_user_permissions

_bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True, slots=True)
class AuthenticatedUser:
    """Resolved authenticated user and their effective permission set."""

    user: User
    permissions: frozenset[str]


def get_app_settings(request: Request) -> Settings:
    """Return the Settings instance bound to the active FastAPI application."""
    settings: Settings = request.app.state.settings
    return settings


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> AuthenticatedUser:
    """Validate Bearer JWT access token and resolve active User + permissions."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError(
            "Authentication credentials were not provided",
            code="NOT_AUTHENTICATED",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(credentials.credentials, settings)
    user = await get_user_by_id(db, payload.user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError(
            "User account is inactive or unavailable",
            code="USER_INACTIVE",
            headers={"WWW-Authenticate": "Bearer"},
        )

    perms = (
        frozenset(await get_user_permissions(db, user.id))
        if user.role == UserRole.ADMIN.value
        else frozenset()
    )
    return AuthenticatedUser(user=user, permissions=perms)


async def require_user(
    current: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthenticatedUser:
    """Require any authenticated active user."""
    return current


async def get_optional_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> AuthenticatedUser | None:
    """Resolve authenticated user when a valid Bearer token is present, else None."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        return None
    try:
        return await get_current_user(credentials, db, settings)
    except UnauthorizedError:
        return None


async def require_verified_user(
    current: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthenticatedUser:
    """Require an authenticated user whose email address has been verified."""
    if current.user.email_verified_at is None:
        raise ForbiddenError(
            "Please verify your email address before performing this action",
            code="EMAIL_NOT_VERIFIED",
        )
    return current


async def require_admin(
    current: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthenticatedUser:
    """Require an internal ADMIN or SUPER_ADMIN account."""
    if current.user.role not in {UserRole.ADMIN.value, UserRole.SUPER_ADMIN.value}:
        raise ForbiddenError("Admin access required", code="ADMIN_REQUIRED")
    return current


async def require_super_admin(
    current: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthenticatedUser:
    """Require a SUPER_ADMIN account."""
    if current.user.role != UserRole.SUPER_ADMIN.value:
        raise ForbiddenError("Super Admin access required", code="SUPER_ADMIN_REQUIRED")
    return current


def require_permission(permission: str) -> Callable[..., Awaitable[AuthenticatedUser]]:
    """Build a FastAPI dependency enforcing a specific ADMIN permission (SUPER_ADMIN bypasses)."""

    async def _dependency(
        current: Annotated[AuthenticatedUser, Depends(require_admin)],
    ) -> AuthenticatedUser:
        if current.user.role == UserRole.SUPER_ADMIN.value:
            return current
        if permission not in current.permissions:
            raise ForbiddenError(
                f"Missing required permission: {permission}",
                code="PERMISSION_DENIED",
                details={"required_permission": permission},
            )
        return current

    return _dependency
