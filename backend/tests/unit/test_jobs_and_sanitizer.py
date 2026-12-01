from datetime import UTC, datetime, timedelta

import pytest

from app.core.exceptions import ValidationAppError
from app.core.sanitizer import sanitize_html, strip_html_tags
from app.core.storage import is_valid_image_magic_bytes
from app.modules.jobs.state_machine import JobStatus, validate_job_transition


def test_sanitize_html_strips_xss_and_preserves_safe_markup() -> None:
    dirty = (
        "<h2>Role Overview</h2><p>Build <strong>scalable</strong> APIs.</p>"
        '<script>alert("xss")</script>'
        '<img src="x" onerror="alert(1)">'
        '<a href="javascript:alert(1)">bad</a>'
        '<a href="https://techsphere.dev" target="_blank">TechSphere</a>'
    )
    cleaned = sanitize_html(dirty)
    assert cleaned is not None
    assert "<h2>Role Overview</h2>" in cleaned
    assert "<strong>scalable</strong>" in cleaned
    assert "<script" not in cleaned
    assert "onerror" not in cleaned
    assert "javascript:" not in cleaned
    assert 'href="https://techsphere.dev"' in cleaned
    assert 'rel="noopener noreferrer"' in cleaned


def test_strip_html_tags_normalizes_whitespace() -> None:
    raw = "<p>Hello <strong>World</strong>!</p>\n<p>Next</p>"
    assert strip_html_tags(raw) == "Hello World ! Next"
    assert strip_html_tags(None) == ""


def test_image_magic_bytes_validation() -> None:
    assert is_valid_image_magic_bytes(b"\x89PNG\r\n\x1a\n\x00\x00\x00\r", "image/png") is True
    assert is_valid_image_magic_bytes(b"\xff\xd8\xff\xe0\x00\x10JFIF", "image/jpeg") is True
    assert is_valid_image_magic_bytes(b"RIFF\x00\x00\x00\x00WEBP", "image/webp") is True
    assert is_valid_image_magic_bytes(b"<svg></svg>", "image/png") is False
    assert is_valid_image_magic_bytes(b"%PDF-1.4", "image/jpeg") is False


def test_job_transition_valid_and_invalid_paths() -> None:
    now = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)

    pub_at, exp_at = validate_job_transition(
        JobStatus.DRAFT.value,
        JobStatus.PUBLISHED.value,
        published_at=None,
        expires_at=now + timedelta(days=30),
        now=now,
    )
    assert pub_at == now
    assert exp_at == now + timedelta(days=30)

    sched_at = now + timedelta(days=2)
    pub_at2, _ = validate_job_transition(
        JobStatus.DRAFT.value,
        JobStatus.SCHEDULED.value,
        published_at=sched_at,
        expires_at=None,
        now=now,
    )
    assert pub_at2 == sched_at

    with pytest.raises(ValidationAppError) as exc:
        validate_job_transition(
            JobStatus.DRAFT.value,
            JobStatus.SCHEDULED.value,
            published_at=now - timedelta(hours=1),
            expires_at=None,
            now=now,
        )
    assert exc.value.code == "INVALID_SCHEDULE_TIME"

    with pytest.raises(ValidationAppError) as exc2:
        validate_job_transition(
            JobStatus.ARCHIVED.value,
            JobStatus.PUBLISHED.value,
            published_at=None,
            expires_at=None,
            now=now,
        )
    assert exc2.value.code == "INVALID_JOB_TRANSITION"
