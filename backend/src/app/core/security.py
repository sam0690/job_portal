import hashlib
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from jwt import InvalidTokenError
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.core.config import Settings
from app.core.database import uuid7
from app.core.exceptions import UnauthorizedError

_password_hash = PasswordHash((Argon2Hasher(),))

# Precomputed hash used to equalize login timing when a user record does not exist.
DUMMY_PASSWORD_HASH: str = _password_hash.hash("dummy-timing-equalization-password-01")

MIN_PASSWORD_LENGTH = 10
MAX_PASSWORD_LENGTH = 128


@dataclass(frozen=True, slots=True)
class AccessTokenPayload:
    """Decoded claims extracted from a verified JWT access token."""

    user_id: UUID
    role: str
    jti: str
    expires_at: datetime


def validate_password_strength(password: str) -> str:
    """Enforce baseline password policy (length >= 10, at least one letter and one digit)."""
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters long")
    if len(password) > MAX_PASSWORD_LENGTH:
        raise ValueError(f"Password must not exceed {MAX_PASSWORD_LENGTH} characters")
    if not any(ch.isalpha() for ch in password) or not any(ch.isdigit() for ch in password):
        raise ValueError("Password must include at least one letter and one number")
    return password


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hash.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    try:
        return _password_hash.verify(plain_password, password_hash)
    except Exception:
        return False


def create_access_token(
    *,
    subject: UUID,
    role: str,
    settings: Settings,
) -> tuple[str, int]:
    """Sign a short-lived JWT access token and return (token, expires_in_seconds)."""
    now = datetime.now(UTC)
    expires_delta = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    expires_at = now + expires_delta
    payload = {
        "sub": str(subject),
        "role": role,
        "type": "access",
        "jti": str(uuid7()),
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    encoded = jwt.encode(
        payload,
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    return encoded, int(expires_delta.total_seconds())


def decode_access_token(token: str, settings: Settings) -> AccessTokenPayload:
    """Verify and decode a JWT access token, raising UnauthorizedError on failure."""
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["sub", "role", "type", "exp", "jti"]},
        )
    except InvalidTokenError as exc:
        raise UnauthorizedError(
            "Invalid or expired access token",
            code="INVALID_ACCESS_TOKEN",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    if payload.get("type") != "access":
        raise UnauthorizedError(
            "Invalid token type",
            code="INVALID_ACCESS_TOKEN",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user_id = UUID(str(payload["sub"]))
        expires_at = datetime.fromtimestamp(int(payload["exp"]), tz=UTC)
    except (ValueError, TypeError) as exc:
        raise UnauthorizedError(
            "Malformed access token claims",
            code="INVALID_ACCESS_TOKEN",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    return AccessTokenPayload(
        user_id=user_id,
        role=str(payload["role"]),
        jti=str(payload["jti"]),
        expires_at=expires_at,
    )


def generate_opaque_token() -> str:
    """Generate a URL-safe 256-bit cryptographically random opaque token."""
    return secrets.token_urlsafe(32)


def hash_opaque_token(raw_token: str) -> str:
    """Compute the deterministic SHA-256 hex digest of an opaque token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
