from datetime import UTC, datetime, timedelta
from uuid import UUID

from arq.connections import ArqRedis
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import uuid7
from app.core.exceptions import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    UnauthorizedError,
)
from app.core.security import (
    DUMMY_PASSWORD_HASH,
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    verify_password,
)
from app.modules.audit.service import record_audit_event
from app.modules.auth.models import RefreshToken, VerificationToken
from app.modules.auth.schemas import (
    AuthResponse,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)
from app.modules.notifications.service import enqueue_email
from app.modules.notifications.templates import (
    build_password_reset_email,
    build_verification_email,
)
from app.modules.users.models import User
from app.modules.users.permissions import UserRole
from app.modules.users.schemas import UserPublicResponse
from app.modules.users.service import (
    get_active_user_by_email,
    get_user_by_id,
    get_user_permissions,
)


def to_user_public_response(user: User, permissions: list[str]) -> UserPublicResponse:
    """Serialize a User ORM model and permission list into UserPublicResponse."""
    return UserPublicResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        phone=user.phone,
        role=user.role,
        is_active=user.is_active,
        email_verified_at=user.email_verified_at,
        permissions=permissions,
    )


def _refresh_ttl_for_role(role: str, settings: Settings) -> timedelta:
    if role in {UserRole.ADMIN.value, UserRole.SUPER_ADMIN.value}:
        return timedelta(hours=settings.ADMIN_REFRESH_TOKEN_EXPIRE_HOURS)
    return timedelta(days=settings.USER_REFRESH_TOKEN_EXPIRE_DAYS)


async def _issue_session(
    db: AsyncSession,
    *,
    user: User,
    settings: Settings,
    family_id: UUID,
    user_agent: str | None,
    ip_address: str | None,
) -> tuple[AuthResponse, str, int]:
    now = datetime.now(UTC)
    refresh_ttl = _refresh_ttl_for_role(user.role, settings)
    raw_refresh = generate_opaque_token()

    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_opaque_token(raw_refresh),
            family_id=family_id,
            expires_at=now + refresh_ttl,
            user_agent=user_agent[:512] if user_agent else None,
            ip_address=ip_address[:45] if ip_address else None,
        )
    )

    access_token, expires_in = create_access_token(
        subject=user.id,
        role=user.role,
        settings=settings,
    )
    permissions = (
        await get_user_permissions(db, user.id) if user.role == UserRole.ADMIN.value else []
    )
    auth_response = AuthResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=to_user_public_response(user, permissions),
    )
    return auth_response, raw_refresh, int(refresh_ttl.total_seconds())


async def register_user(
    db: AsyncSession,
    *,
    payload: RegisterRequest,
    settings: Settings,
    arq_pool: ArqRedis,
    ip_address: str | None = None,
) -> UserPublicResponse:
    """Register a new candidate account and enqueue email verification."""
    existing = await get_active_user_by_email(db, str(payload.email))
    if existing is not None:
        raise ConflictError(
            "An account with this email already exists",
            code="EMAIL_ALREADY_EXISTS",
        )

    now = datetime.now(UTC)
    user = User(
        email=str(payload.email).strip(),
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        phone=payload.phone.strip() if payload.phone else None,
        role=UserRole.USER.value,
        is_active=True,
        email_verified_at=None,
    )
    db.add(user)
    await db.flush()

    raw_token = generate_opaque_token()
    db.add(
        VerificationToken(
            user_id=user.id,
            token_hash=hash_opaque_token(raw_token),
            purpose="EMAIL_VERIFY",
            expires_at=now + timedelta(hours=settings.EMAIL_VERIFY_TOKEN_EXPIRE_HOURS),
        )
    )

    await record_audit_event(
        db,
        actor_id=user.id,
        action="auth.registered",
        resource_type="user",
        resource_id=str(user.id),
        metadata={"email": user.email},
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(user)

    verify_url = f"{settings.FRONTEND_URL.rstrip('/')}/verify-email?token={raw_token}"
    rendered = build_verification_email(full_name=user.full_name, verify_url=verify_url)
    await enqueue_email(
        arq_pool,
        to_email=user.email,
        subject=rendered.subject,
        html_body=rendered.html_body,
        text_body=rendered.text_body,
    )

    return to_user_public_response(user, [])


async def login_user(
    db: AsyncSession,
    *,
    payload: LoginRequest,
    settings: Settings,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[AuthResponse, str, int]:
    """Authenticate a user and issue an access token + rotating refresh token."""
    user = await get_active_user_by_email(db, str(payload.email))
    if user is None:
        verify_password(payload.password, DUMMY_PASSWORD_HASH)
        raise UnauthorizedError("Invalid email or password", code="INVALID_CREDENTIALS")

    if not verify_password(payload.password, user.password_hash):
        await record_audit_event(
            db,
            actor_id=None,
            action="auth.login_failed",
            resource_type="user",
            resource_id=str(user.id),
            metadata={"email": user.email},
            ip_address=ip_address,
        )
        await db.commit()
        raise UnauthorizedError("Invalid email or password", code="INVALID_CREDENTIALS")

    if not user.is_active:
        raise ForbiddenError("User account is inactive", code="USER_INACTIVE")

    user.last_login_at = datetime.now(UTC)
    auth_response, raw_refresh, max_age = await _issue_session(
        db,
        user=user,
        settings=settings,
        family_id=uuid7(),
        user_agent=user_agent,
        ip_address=ip_address,
    )
    await record_audit_event(
        db,
        actor_id=user.id,
        action="auth.login_success",
        resource_type="user",
        resource_id=str(user.id),
        ip_address=ip_address,
    )
    await db.commit()
    return auth_response, raw_refresh, max_age


async def refresh_session(
    db: AsyncSession,
    *,
    raw_refresh_token: str | None,
    settings: Settings,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[AuthResponse, str, int]:
    """Rotate a refresh token; revoke the entire token family on reuse."""
    if not raw_refresh_token:
        raise UnauthorizedError("Refresh token is missing", code="REFRESH_TOKEN_MISSING")

    token_hash = hash_opaque_token(raw_refresh_token)
    stmt = select(RefreshToken).where(RefreshToken.token_hash == token_hash)
    token = (await db.execute(stmt)).scalar_one_or_none()
    if token is None:
        raise UnauthorizedError("Invalid refresh token", code="INVALID_REFRESH_TOKEN")

    now = datetime.now(UTC)
    if token.revoked_at is not None:
        await db.execute(
            update(RefreshToken)
            .where(
                RefreshToken.family_id == token.family_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        await record_audit_event(
            db,
            actor_id=token.user_id,
            action="auth.refresh_reuse_detected",
            resource_type="refresh_token_family",
            resource_id=str(token.family_id),
            ip_address=ip_address,
        )
        await db.commit()
        raise UnauthorizedError(
            "Refresh token reuse detected; session revoked",
            code="REFRESH_TOKEN_REUSED",
        )

    if token.expires_at <= now:
        raise UnauthorizedError("Refresh token has expired", code="REFRESH_TOKEN_EXPIRED")

    user = await get_user_by_id(db, token.user_id)
    if user is None or not user.is_active:
        token.revoked_at = now
        await db.commit()
        raise UnauthorizedError(
            "User account is inactive or unavailable",
            code="USER_INACTIVE",
        )

    token.revoked_at = now
    auth_response, new_raw_refresh, max_age = await _issue_session(
        db,
        user=user,
        settings=settings,
        family_id=token.family_id,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    await db.commit()
    return auth_response, new_raw_refresh, max_age


async def logout_session(
    db: AsyncSession,
    *,
    raw_refresh_token: str | None,
    ip_address: str | None = None,
) -> None:
    """Revoke the current refresh token if present."""
    if not raw_refresh_token:
        return

    token_hash = hash_opaque_token(raw_refresh_token)
    stmt = select(RefreshToken).where(RefreshToken.token_hash == token_hash)
    token = (await db.execute(stmt)).scalar_one_or_none()
    if token is not None and token.revoked_at is None:
        token.revoked_at = datetime.now(UTC)
        await record_audit_event(
            db,
            actor_id=token.user_id,
            action="auth.logout",
            resource_type="refresh_token",
            resource_id=str(token.id),
            ip_address=ip_address,
        )
        await db.commit()


async def verify_email_token(
    db: AsyncSession,
    *,
    payload: VerifyEmailRequest,
    ip_address: str | None = None,
) -> None:
    """Validate an EMAIL_VERIFY token and mark the user's email as verified."""
    token_hash = hash_opaque_token(payload.token)
    stmt = select(VerificationToken).where(
        VerificationToken.token_hash == token_hash,
        VerificationToken.purpose == "EMAIL_VERIFY",
    )
    vtoken = (await db.execute(stmt)).scalar_one_or_none()
    now = datetime.now(UTC)

    if vtoken is None or vtoken.used_at is not None or vtoken.expires_at <= now:
        raise BadRequestError(
            "Invalid or expired verification token",
            code="INVALID_VERIFICATION_TOKEN",
        )

    user = await get_user_by_id(db, vtoken.user_id)
    if user is None or not user.is_active:
        raise BadRequestError(
            "Invalid or expired verification token",
            code="INVALID_VERIFICATION_TOKEN",
        )

    vtoken.used_at = now
    if user.email_verified_at is None:
        user.email_verified_at = now

    await record_audit_event(
        db,
        actor_id=user.id,
        action="auth.email_verified",
        resource_type="user",
        resource_id=str(user.id),
        ip_address=ip_address,
    )
    await db.commit()


async def request_password_reset(
    db: AsyncSession,
    *,
    payload: ForgotPasswordRequest,
    settings: Settings,
    arq_pool: ArqRedis,
    ip_address: str | None = None,
) -> None:
    """Issue a single-use PASSWORD_RESET token and enqueue reset email if user exists."""
    user = await get_active_user_by_email(db, str(payload.email))
    if user is None or not user.is_active:
        return

    now = datetime.now(UTC)
    await db.execute(
        update(VerificationToken)
        .where(
            VerificationToken.user_id == user.id,
            VerificationToken.purpose == "PASSWORD_RESET",
            VerificationToken.used_at.is_(None),
        )
        .values(used_at=now)
    )

    raw_token = generate_opaque_token()
    db.add(
        VerificationToken(
            user_id=user.id,
            token_hash=hash_opaque_token(raw_token),
            purpose="PASSWORD_RESET",
            expires_at=now + timedelta(minutes=settings.PASSWORD_RESET_TOKEN_EXPIRE_MINUTES),
        )
    )
    await record_audit_event(
        db,
        actor_id=user.id,
        action="auth.password_reset_requested",
        resource_type="user",
        resource_id=str(user.id),
        ip_address=ip_address,
    )
    await db.commit()

    reset_url = f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={raw_token}"
    rendered = build_password_reset_email(full_name=user.full_name, reset_url=reset_url)
    await enqueue_email(
        arq_pool,
        to_email=user.email,
        subject=rendered.subject,
        html_body=rendered.html_body,
        text_body=rendered.text_body,
    )


async def reset_password_with_token(
    db: AsyncSession,
    *,
    payload: ResetPasswordRequest,
    ip_address: str | None = None,
) -> None:
    """Validate a PASSWORD_RESET token, update password, and revoke all active sessions."""
    token_hash = hash_opaque_token(payload.token)
    stmt = select(VerificationToken).where(
        VerificationToken.token_hash == token_hash,
        VerificationToken.purpose == "PASSWORD_RESET",
    )
    vtoken = (await db.execute(stmt)).scalar_one_or_none()
    now = datetime.now(UTC)

    if vtoken is None or vtoken.used_at is not None or vtoken.expires_at <= now:
        raise BadRequestError(
            "Invalid or expired password reset token",
            code="INVALID_RESET_TOKEN",
        )

    user = await get_user_by_id(db, vtoken.user_id)
    if user is None or not user.is_active:
        raise BadRequestError(
            "Invalid or expired password reset token",
            code="INVALID_RESET_TOKEN",
        )

    user.password_hash = hash_password(payload.new_password)
    vtoken.used_at = now

    await db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.user_id == user.id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )

    await record_audit_event(
        db,
        actor_id=user.id,
        action="auth.password_reset_completed",
        resource_type="user",
        resource_id=str(user.id),
        ip_address=ip_address,
    )
    await db.commit()
