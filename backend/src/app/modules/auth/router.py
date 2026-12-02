from typing import Annotated

from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import get_db
from app.core.rate_limit import get_client_ip, rate_limit, stacked_rate_limit
from app.core.redis import get_arq_pool
from app.modules.auth.dependencies import AuthenticatedUser, get_app_settings, require_user
from app.modules.auth.schemas import (
    AuthResponse,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)
from app.modules.auth.service import (
    login_user,
    logout_session,
    refresh_session,
    register_user,
    request_password_reset,
    reset_password_with_token,
    to_user_public_response,
    verify_email_token,
)
from app.modules.users.schemas import UserPublicResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_refresh_cookie(
    response: Response,
    *,
    raw_token: str,
    max_age: int,
    settings: Settings,
) -> None:
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=raw_token,
        max_age=max_age,
        httponly=True,
        secure=settings.is_cookie_secure,
        samesite="lax",
        path=f"{settings.API_V1_PREFIX}/auth",
    )


def _clear_refresh_cookie(response: Response, *, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        httponly=True,
        secure=settings.is_cookie_secure,
        samesite="lax",
        path=f"{settings.API_V1_PREFIX}/auth",
    )


@router.post(
    "/register",
    response_model=UserPublicResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=stacked_rate_limit("auth_register", burst=(5, 60), sustained=(20, 3600)),
)
async def register(
    request: Request,
    payload: RegisterRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_app_settings)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
) -> UserPublicResponse:
    """Register a new candidate account and send an email verification link."""
    return await register_user(
        db,
        payload=payload,
        settings=settings,
        arq_pool=arq_pool,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/login",
    response_model=AuthResponse,
    dependencies=stacked_rate_limit("auth_login", burst=(5, 60), sustained=(20, 3600)),
)
async def login(
    request: Request,
    response: Response,
    payload: LoginRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> AuthResponse:
    """Authenticate with email + password and receive access token + HttpOnly refresh cookie."""
    auth_response, raw_refresh, max_age = await login_user(
        db,
        payload=payload,
        settings=settings,
        user_agent=request.headers.get("User-Agent"),
        ip_address=get_client_ip(request),
    )
    _set_refresh_cookie(response, raw_token=raw_refresh, max_age=max_age, settings=settings)
    return auth_response


@router.post(
    "/refresh",
    response_model=AuthResponse,
    dependencies=[Depends(rate_limit("auth_refresh", max_requests=30, window_seconds=60))],
)
async def refresh(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> AuthResponse:
    """Rotate the HttpOnly refresh cookie and return a fresh access token."""
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    try:
        auth_response, new_raw_refresh, max_age = await refresh_session(
            db,
            raw_refresh_token=raw_refresh,
            settings=settings,
            user_agent=request.headers.get("User-Agent"),
            ip_address=get_client_ip(request),
        )
    except Exception:
        _clear_refresh_cookie(response, settings=settings)
        raise

    _set_refresh_cookie(response, raw_token=new_raw_refresh, max_age=max_age, settings=settings)
    return auth_response


@router.post("/logout", response_model=MessageResponse)
async def logout(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> MessageResponse:
    """Revoke the current refresh token and clear the auth cookie."""
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    await logout_session(
        db,
        raw_refresh_token=raw_refresh,
        ip_address=get_client_ip(request),
    )
    _clear_refresh_cookie(response, settings=settings)
    return MessageResponse(message="Logged out successfully")


@router.post(
    "/verify-email",
    response_model=MessageResponse,
    dependencies=stacked_rate_limit("auth_verify_email", burst=(5, 60), sustained=(20, 3600)),
)
async def verify_email(
    request: Request,
    payload: VerifyEmailRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Confirm a user's email address using a single-use verification token."""
    await verify_email_token(
        db,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return MessageResponse(message="Email verified successfully")


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    dependencies=stacked_rate_limit("auth_forgot_password", burst=(5, 60), sustained=(20, 3600)),
)
async def forgot_password(
    request: Request,
    payload: ForgotPasswordRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_app_settings)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
) -> MessageResponse:
    """Request a password reset email (always returns a generic 200 response)."""
    await request_password_reset(
        db,
        payload=payload,
        settings=settings,
        arq_pool=arq_pool,
        ip_address=get_client_ip(request),
    )
    return MessageResponse(
        message="If an account with that email exists, a password reset link has been sent."
    )


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    dependencies=stacked_rate_limit("auth_reset_password", burst=(5, 60), sustained=(20, 3600)),
)
async def reset_password(
    request: Request,
    payload: ResetPasswordRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Reset a user's password with a single-use token and revoke all active sessions."""
    await reset_password_with_token(
        db,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return MessageResponse(message="Password has been reset successfully")


@router.get("/me", response_model=UserPublicResponse)
async def me(
    current: Annotated[AuthenticatedUser, Depends(require_user)],
) -> UserPublicResponse:
    """Return the currently authenticated user's profile and effective permissions."""
    return to_user_public_response(current.user, sorted(current.permissions))
