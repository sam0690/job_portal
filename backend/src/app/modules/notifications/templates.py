from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.core.config import get_settings

_TEMPLATES_DIR = Path(__file__).resolve().parent / "templates"

_JINJA_ENV = Environment(
    loader=FileSystemLoader(_TEMPLATES_DIR),
    autoescape=select_autoescape(enabled_extensions=("html", "xml"), default_for_string=True),
    trim_blocks=True,
    lstrip_blocks=True,
)

# Mirrors frontend/src/features/shared/lib/status-semantics.ts
_APPLICATION_STATUS_SEMANTICS: dict[str, tuple[str, str]] = {
    "SUBMITTED": ("Applied", "warning"),
    "UNDER_REVIEW": ("Under Review", "warning"),
    "SHORTLISTED": ("Shortlisted", "success"),
    "INTERVIEW": ("Interview", "success"),
    "OFFERED": ("Offered", "success"),
    "HIRED": ("Hired", "success"),
    "REJECTED": ("Rejected", "danger"),
    "WITHDRAWN": ("Withdrawn", "danger"),
}


@dataclass(frozen=True, slots=True)
class RenderedEmail:
    """Rendered transactional email subject, HTML body, and plain-text body."""

    subject: str
    html_body: str
    text_body: str


def _render_html(template_name: str, **context: object) -> str:
    """Render an HTML email template with shared TechSphere portal context."""
    frontend_url = get_settings().FRONTEND_URL.rstrip("/")
    template = _JINJA_ENV.get_template(template_name)
    return template.render(
        frontend_url=frontend_url,
        current_year=datetime.now(UTC).year,
        **context,
    )


def _application_status_meta(status: str) -> tuple[str, str]:
    """Return human-readable label and semantic tone for an application status."""
    normalized = status.strip().upper()
    if normalized in _APPLICATION_STATUS_SEMANTICS:
        return _APPLICATION_STATUS_SEMANTICS[normalized]
    return (status.replace("_", " ").title(), "neutral")


def build_verification_email(*, full_name: str, verify_url: str) -> RenderedEmail:
    """Render the account email verification message."""
    subject = "Verify your TechSphere Portal email address"
    html_body = _render_html(
        "verification.html",
        full_name=full_name,
        verify_url=verify_url,
    )
    text_body = (
        f"Hi {full_name},\n\n"
        "Welcome to TechSphere Portal. Please confirm your email address "
        "using the link below:\n\n"
        f"{verify_url}\n\n"
        "This link expires in 24 hours. If you did not create an account, "
        "you can ignore this email.\n"
    )
    return RenderedEmail(subject=subject, html_body=html_body, text_body=text_body)


def build_password_reset_email(*, full_name: str, reset_url: str) -> RenderedEmail:
    """Render the password reset request message."""
    subject = "Reset your TechSphere Portal password"
    html_body = _render_html(
        "password_reset.html",
        full_name=full_name,
        reset_url=reset_url,
    )
    text_body = (
        f"Hi {full_name},\n\n"
        "We received a request to reset your password. "
        "Use the link below to choose a new password:\n\n"
        f"{reset_url}\n\n"
        "This link expires in 60 minutes. If you did not request a reset, "
        "you can safely ignore this email.\n"
    )
    return RenderedEmail(subject=subject, html_body=html_body, text_body=text_body)


def build_application_received_email(
    *,
    full_name: str,
    job_title: str,
    company_name: str,
) -> RenderedEmail:
    """Render the confirmation email sent after a candidate submits a job application."""
    frontend_url = get_settings().FRONTEND_URL.rstrip("/")
    subject = f"Application received: {job_title} at {company_name}"
    html_body = _render_html(
        "application_received.html",
        full_name=full_name,
        job_title=job_title,
        company_name=company_name,
        dashboard_applications_url=f"{frontend_url}/dashboard/applications",
    )
    text_body = (
        f"Hi {full_name},\n\n"
        f"We have received your application for {job_title} at {company_name}.\n\n"
        "You can track updates to your application status anytime from your "
        f"TechSphere Portal dashboard: {frontend_url}/dashboard/applications\n"
    )
    return RenderedEmail(subject=subject, html_body=html_body, text_body=text_body)


def build_application_status_email(
    *,
    full_name: str,
    job_title: str,
    company_name: str,
    new_status: str,
    note: str | None = None,
) -> RenderedEmail:
    """Render the notification email sent when an admin updates application status."""
    frontend_url = get_settings().FRONTEND_URL.rstrip("/")
    status_label, status_tone = _application_status_meta(new_status)
    subject = f"Application update: {job_title} ({status_label})"
    note_text = f"\nNote from the hiring team:\n{note}\n" if note else ""
    html_body = _render_html(
        "application_status.html",
        full_name=full_name,
        job_title=job_title,
        company_name=company_name,
        status_label=status_label,
        status_tone=status_tone,
        note=note,
        dashboard_applications_url=f"{frontend_url}/dashboard/applications",
    )
    text_body = (
        f"Hi {full_name},\n\n"
        f"Your application for {job_title} at {company_name} has moved to {status_label}.\n"
        f"{note_text}\n"
        "Sign in to TechSphere Portal to view your application timeline: "
        f"{frontend_url}/dashboard/applications\n"
    )
    return RenderedEmail(subject=subject, html_body=html_body, text_body=text_body)


def build_course_enrollment_email(
    *,
    full_name: str,
    course_title: str,
    course_url: str,
) -> RenderedEmail:
    """Render the confirmation email sent when a student enrolls in a course."""
    subject = f"Enrolled in {course_title}"
    html_body = _render_html(
        "course_enrollment.html",
        full_name=full_name,
        course_title=course_title,
        course_url=course_url,
    )
    text_body = (
        f"Hi {full_name},\n\n"
        f"You are now enrolled in {course_title} on TechSphere Portal.\n\n"
        f"Start learning: {course_url}\n"
    )
    return RenderedEmail(subject=subject, html_body=html_body, text_body=text_body)


def build_payment_receipt_email(
    *,
    full_name: str,
    order_number: str,
    course_title: str,
    amount_npr: str,
    provider: str,
    course_url: str,
) -> RenderedEmail:
    """Render the payment receipt email sent when a paid order unlocks enrollment."""
    subject = f"Payment receipt ({order_number}) — {course_title}"
    html_body = _render_html(
        "payment_receipt.html",
        full_name=full_name,
        order_number=order_number,
        course_title=course_title,
        amount_npr=amount_npr,
        provider=provider,
        course_url=course_url,
    )
    text_body = (
        f"Hi {full_name},\n\n"
        f"Thank you! Your payment of NPR {amount_npr} via {provider} for {course_title} "
        f"(Order {order_number}) has been verified.\n\n"
        f"Start learning: {course_url}\n"
    )
    return RenderedEmail(subject=subject, html_body=html_body, text_body=text_body)


def build_order_refunded_email(
    *,
    full_name: str,
    order_number: str,
    course_title: str,
    amount_npr: str,
    reason: str,
) -> RenderedEmail:
    """Render the notification email sent when an admin refunds a paid order."""
    frontend_url = get_settings().FRONTEND_URL.rstrip("/")
    subject = f"Order refunded ({order_number}) — {course_title}"
    html_body = _render_html(
        "order_refunded.html",
        full_name=full_name,
        order_number=order_number,
        course_title=course_title,
        amount_npr=amount_npr,
        reason=reason,
        dashboard_orders_url=f"{frontend_url}/dashboard/orders",
    )
    text_body = (
        f"Hi {full_name},\n\n"
        f"Your order {order_number} for {course_title} (NPR {amount_npr}) has been refunded, "
        "and course enrollment has been revoked.\n\n"
        f"Reason: {reason}\n\n"
        f"View order history: {frontend_url}/dashboard/orders\n"
    )
    return RenderedEmail(subject=subject, html_body=html_body, text_body=text_body)
