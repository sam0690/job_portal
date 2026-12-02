import pytest

from app.core.config import Settings
from app.core.exceptions import ServiceUnavailableError
from app.core.storage import StorageService, sanitize_filename
from app.modules.candidates.service import calculate_profile_completeness


def test_sanitize_filename_strips_unsafe_chars() -> None:
    assert sanitize_filename("../../etc/passwd") == "etc_passwd"
    assert sanitize_filename("My Resume (2026)!.pdf") == "My_Resume_2026_.pdf"
    assert sanitize_filename("...") == "document.pdf"


def test_calculate_profile_completeness_bounds() -> None:
    empty = calculate_profile_completeness(
        headline=None,
        summary=None,
        location=None,
        years_of_experience=None,
        education_count=0,
        experience_count=0,
        skill_count=0,
        has_verified_cv=False,
    )
    assert empty == 0

    full = calculate_profile_completeness(
        headline="Backend Engineer",
        summary="Experienced Python developer",
        location="Kathmandu",
        years_of_experience=5,
        education_count=1,
        experience_count=2,
        skill_count=3,
        has_verified_cv=True,
    )
    assert full == 100


async def test_storage_service_raises_when_unconfigured() -> None:
    settings = Settings(B2_ENDPOINT_URL=None, B2_KEY_ID=None, B2_APPLICATION_KEY=None)
    storage = StorageService(settings)
    with pytest.raises(ServiceUnavailableError) as exc_info:
        await storage.create_presigned_put_url(
            bucket_type="PRIVATE",
            storage_key="cvs/test/file.pdf",
            content_type="application/pdf",
            content_length=1024,
        )
    assert exc_info.value.code == "STORAGE_NOT_CONFIGURED"


async def test_storage_service_presigned_get_url_disposition_and_ttl() -> None:
    from unittest.mock import MagicMock

    settings = Settings(
        _env_file=None,
        B2_ENDPOINT_URL="https://s3.us-east-005.backblazeb2.com",
        B2_KEY_ID="test-key",
        B2_APPLICATION_KEY="test-secret",
    )
    assert 120 <= settings.B2_PRESIGNED_GET_EXPIRE_SECONDS <= 300

    storage = StorageService(settings)
    mock_client = MagicMock()
    mock_client.generate_presigned_url.return_value = "https://s3.example.test/signed"
    storage._client = mock_client

    url_inline = await storage.create_presigned_get_url(
        bucket_type="PRIVATE",
        storage_key="cvs/u1/f1.pdf",
        filename="My Resume (2026).pdf",
        content_type="application/pdf",
        disposition="inline",
    )
    assert url_inline == "https://s3.example.test/signed"
    _, kwargs_inline = mock_client.generate_presigned_url.call_args
    assert kwargs_inline["Params"]["ResponseContentType"] == "application/pdf"
    assert (
        kwargs_inline["Params"]["ResponseContentDisposition"]
        == 'inline; filename="My_Resume_2026_.pdf"'
    )
    assert kwargs_inline["ExpiresIn"] == settings.B2_PRESIGNED_GET_EXPIRE_SECONDS

    await storage.create_presigned_get_url(
        bucket_type="PRIVATE",
        storage_key="cvs/u1/f1.pdf",
        filename="My Resume (2026).pdf",
        content_type="application/pdf",
        disposition="attachment",
    )
    _, kwargs_att = mock_client.generate_presigned_url.call_args
    assert (
        kwargs_att["Params"]["ResponseContentDisposition"]
        == 'attachment; filename="My_Resume_2026_.pdf"'
    )
