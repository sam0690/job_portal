from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core.config import Settings
from app.core.database import uuid7
from app.core.exceptions import UnauthorizedError
from app.core.security import (
    create_access_token,
    decode_access_token,
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    validate_password_strength,
    verify_password,
)


def test_argon2id_hash_and_verify() -> None:
    hashed = hash_password("StrongPass123")
    assert hashed.startswith("$argon2id$")
    assert verify_password("StrongPass123", hashed) is True
    assert verify_password("WrongPass123", hashed) is False


def test_password_strength_validation() -> None:
    assert validate_password_strength("ValidPass123") == "ValidPass123"
    with pytest.raises(ValueError, match="at least 10"):
        validate_password_strength("Short1")
    with pytest.raises(ValueError, match="letter and one number"):
        validate_password_strength("alllettersonly")
    with pytest.raises(ValueError, match="letter and one number"):
        validate_password_strength("12345678901")


def test_access_token_roundtrip_and_tamper_rejection() -> None:
    settings = Settings()
    uid = uuid7()
    token, expires_in = create_access_token(subject=uid, role="USER", settings=settings)
    assert expires_in == settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60

    payload = decode_access_token(token, settings)
    assert payload.user_id == uid
    assert payload.role == "USER"

    with pytest.raises(UnauthorizedError):
        decode_access_token(f"{token}tampered", settings)


def test_expired_access_token_rejected() -> None:
    settings = Settings()
    expired_payload = {
        "sub": str(uuid7()),
        "role": "USER",
        "type": "access",
        "jti": str(uuid7()),
        "iat": int((datetime.now(UTC) - timedelta(hours=2)).timestamp()),
        "exp": int((datetime.now(UTC) - timedelta(hours=1)).timestamp()),
    }
    encoded = jwt.encode(
        expired_payload,
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    with pytest.raises(UnauthorizedError):
        decode_access_token(encoded, settings)


def test_opaque_token_hash_is_deterministic_sha256() -> None:
    raw = generate_opaque_token()
    digest = hash_opaque_token(raw)
    assert len(digest) == 64
    assert digest == hash_opaque_token(raw)
