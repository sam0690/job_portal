import pytest

from app.modules.notifications.templates import (
    RenderedEmail,
    build_application_received_email,
    build_application_status_email,
    build_course_enrollment_email,
    build_order_refunded_email,
    build_password_reset_email,
    build_payment_receipt_email,
    build_verification_email,
)


def _assert_shared_layout(rendered: RenderedEmail) -> None:
    """Assert that every transactional email uses the shared TechSphere base layout."""
    assert rendered.subject
    assert rendered.text_body
    assert "<!DOCTYPE html>" in rendered.html_body
    assert "max-width:600px" in rendered.html_body
    assert "#f7f9f8" in rendered.html_body  # outer neutral background
    assert "#06525c" in rendered.html_body  # primary brand teal
    assert "#dce5e2" in rendered.html_body  # 1px card border
    assert "TechSphere" in rendered.html_body
    assert "/contact" in rendered.html_body
    assert "/privacy" in rendered.html_body


def test_build_verification_email() -> None:
    rendered = build_verification_email(
        full_name="Aarav Sharma",
        verify_url="https://techsphere.dev/verify-email?token=abc123",
    )
    _assert_shared_layout(rendered)
    assert "Verify Email Address" in rendered.html_body
    assert "https://techsphere.dev/verify-email?token=abc123" in rendered.html_body
    assert "24 hours" in rendered.html_body
    assert "https://techsphere.dev/verify-email?token=abc123" in rendered.text_body


def test_build_password_reset_email() -> None:
    rendered = build_password_reset_email(
        full_name="Sita Rai",
        reset_url="https://techsphere.dev/reset-password?token=xyz789",
    )
    _assert_shared_layout(rendered)
    assert "Reset Password" in rendered.html_body
    assert "60 minutes" in rendered.html_body
    assert "https://techsphere.dev/reset-password?token=xyz789" in rendered.html_body
    assert "https://techsphere.dev/reset-password?token=xyz789" in rendered.text_body


def test_build_application_received_email() -> None:
    rendered = build_application_received_email(
        full_name="Kiran Thapa",
        job_title="Senior Backend Engineer",
        company_name="TechSphere Labs",
    )
    _assert_shared_layout(rendered)
    assert "Senior Backend Engineer" in rendered.html_body
    assert "TechSphere Labs" in rendered.html_body
    assert "#fffbeb" in rendered.html_body  # amber Applied badge
    assert "Track Application" in rendered.html_body


@pytest.mark.parametrize(
    ("status", "expected_label", "expected_bg"),
    [
        ("SHORTLISTED", "Shortlisted", "#ecfdf5"),
        ("UNDER_REVIEW", "Under Review", "#fffbeb"),
        ("REJECTED", "Rejected", "#fff1f2"),
        ("INTERVIEW", "Interview", "#ecfdf5"),
        ("WITHDRAWN", "Withdrawn", "#fff1f2"),
    ],
)
def test_build_application_status_email_badges(
    status: str,
    expected_label: str,
    expected_bg: str,
) -> None:
    rendered = build_application_status_email(
        full_name="Nisha Gurung",
        job_title="Frontend Engineer",
        company_name="CloudNepal",
        new_status=status,
        note="Strong portfolio and clean TypeScript code.",
    )
    _assert_shared_layout(rendered)
    assert expected_label in rendered.subject
    assert expected_label in rendered.html_body
    assert expected_bg in rendered.html_body
    assert "Note from the hiring team" in rendered.html_body
    assert "Strong portfolio and clean TypeScript code." in rendered.html_body


def test_build_course_enrollment_email() -> None:
    rendered = build_course_enrollment_email(
        full_name="Bikash Adhikari",
        course_title="Production FastAPI & PostgreSQL",
        course_url="https://techsphere.dev/dashboard/courses/fastapi/learn",
    )
    _assert_shared_layout(rendered)
    assert "#ecfdf5" in rendered.html_body  # emerald Enrolled badge
    assert "Enrolled" in rendered.html_body
    assert "Start Learning" in rendered.html_body
    assert "https://techsphere.dev/dashboard/courses/fastapi/learn" in rendered.html_body


def test_build_payment_receipt_email() -> None:
    rendered = build_payment_receipt_email(
        full_name="Priya KC",
        order_number="ORD-2026-0042",
        course_title="System Design Mastery",
        amount_npr="4,500.00",
        provider="ESEWA",
        course_url="https://techsphere.dev/dashboard/courses/system-design/learn",
    )
    _assert_shared_layout(rendered)
    assert "#ecfdf5" in rendered.html_body  # emerald Paid badge
    assert "ORD-2026-0042" in rendered.html_body
    assert "NPR 4,500.00" in rendered.html_body
    assert "ESEWA" in rendered.html_body


def test_build_order_refunded_email() -> None:
    rendered = build_order_refunded_email(
        full_name="Rohan Shrestha",
        order_number="ORD-2026-0099",
        course_title="Kubernetes in Production",
        amount_npr="6,000.00",
        reason="Duplicate payment requested by student.",
    )
    _assert_shared_layout(rendered)
    assert "#fff1f2" in rendered.html_body  # rose Refunded badge
    assert "ORD-2026-0099" in rendered.html_body
    assert "NPR 6,000.00" in rendered.html_body
    assert "Duplicate payment requested by student." in rendered.html_body


def test_html_autoescaping_prevents_injection() -> None:
    rendered = build_application_status_email(
        full_name='<script>alert("xss")</script>',
        job_title="<b>Engineer</b>",
        company_name="Acme & Co",
        new_status="UNDER_REVIEW",
        note='<img src=x onerror="alert(1)">',
    )
    assert "<script>" not in rendered.html_body
    assert "&lt;script&gt;" in rendered.html_body
    assert "&lt;b&gt;Engineer&lt;/b&gt;" in rendered.html_body
    assert "Acme &amp; Co" in rendered.html_body
    assert '<img src=x onerror="alert(1)">' not in rendered.html_body
