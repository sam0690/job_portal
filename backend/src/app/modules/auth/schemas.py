from pydantic import BaseModel, EmailStr, Field, field_validator

from app.core.security import validate_password_strength
from app.modules.users.schemas import UserPublicResponse


class RegisterRequest(BaseModel):
    """Payload for candidate self-registration."""

    email: EmailStr
    full_name: str = Field(min_length=2, max_length=150)
    phone: str | None = Field(default=None, max_length=30)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)


class LoginRequest(BaseModel):
    """Payload for email + password authentication."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class VerifyEmailRequest(BaseModel):
    """Payload for confirming an email verification token."""

    token: str = Field(min_length=16, max_length=256)


class ForgotPasswordRequest(BaseModel):
    """Payload for requesting a password reset link."""

    email: EmailStr


class ResetPasswordRequest(BaseModel):
    """Payload for completing a password reset with a single-use token."""

    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=10, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)


class AuthResponse(BaseModel):
    """Authenticated session response carrying short-lived JWT access token."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserPublicResponse


class MessageResponse(BaseModel):
    """Generic status message response."""

    message: str
