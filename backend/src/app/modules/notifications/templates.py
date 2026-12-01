import html
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class RenderedEmail:
    """Rendered transactional email subject, HTML body, and plain-text body."""

    subject: str
    html_body: str
    text_body: str


def build_verification_email(*, full_name: str, verify_url: str) -> RenderedEmail:
    """Render the account email verification message."""
    safe_name = html.escape(full_name)
    safe_url = html.escape(verify_url, quote=True)
    subject = "Verify your TechSphere Portal email address"
    html_body = (
        f"<p>Hi {safe_name},</p>"
        "<p>Welcome to TechSphere Portal. Please confirm your email address "
        "by clicking the link below:</p>"
        f'<p><a href="{safe_url}">Verify Email Address</a></p>'
        "<p>This link expires in 24 hours. If you did not create an account, "
        "you can ignore this email.</p>"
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
    safe_name = html.escape(full_name)
    safe_url = html.escape(reset_url, quote=True)
    subject = "Reset your TechSphere Portal password"
    html_body = (
        f"<p>Hi {safe_name},</p>"
        "<p>We received a request to reset your password. "
        "Use the link below to choose a new password:</p>"
        f'<p><a href="{safe_url}">Reset Password</a></p>'
        "<p>This link expires in 60 minutes. If you did not request a reset, "
        "you can safely ignore this email.</p>"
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
    safe_name = html.escape(full_name)
    safe_job = html.escape(job_title)
    safe_company = html.escape(company_name)
    subject = f"Application received: {job_title} at {company_name}"
    html_body = (
        f"<p>Hi {safe_name},</p>"
        f"<p>We have received your application for <strong>{safe_job}</strong> "
        f"at <strong>{safe_company}</strong>.</p>"
        "<p>You can track updates to your application status anytime from your "
        "TechSphere Portal dashboard.</p>"
    )
    text_body = (
        f"Hi {full_name},\n\n"
        f"We have received your application for {job_title} at {company_name}.\n\n"
        "You can track updates to your application status anytime from your "
        "TechSphere Portal dashboard.\n"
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
    safe_name = html.escape(full_name)
    safe_job = html.escape(job_title)
    safe_company = html.escape(company_name)
    readable_status = new_status.replace("_", " ").title()
    safe_status = html.escape(readable_status)
    subject = f"Application update: {job_title} ({readable_status})"
    note_html = (
        f"<p><strong>Note from the hiring team:</strong> {html.escape(note)}</p>" if note else ""
    )
    note_text = f"\nNote from the hiring team:\n{note}\n" if note else ""
    html_body = (
        f"<p>Hi {safe_name},</p>"
        f"<p>Your application for <strong>{safe_job}</strong> at <strong>{safe_company}</strong> "
        f"has moved to <strong>{safe_status}</strong>.</p>"
        f"{note_html}"
        "<p>Sign in to TechSphere Portal to view your application timeline.</p>"
    )
    text_body = (
        f"Hi {full_name},\n\n"
        f"Your application for {job_title} at {company_name} has moved to {readable_status}.\n"
        f"{note_text}\n"
        "Sign in to TechSphere Portal to view your application timeline.\n"
    )
    return RenderedEmail(subject=subject, html_body=html_body, text_body=text_body)


def build_course_enrollment_email(
    *,
    full_name: str,
    course_title: str,
    course_url: str,
) -> RenderedEmail:
    """Render the confirmation email sent when a student enrolls in a course."""
    safe_name = html.escape(full_name)
    safe_course = html.escape(course_title)
    safe_url = html.escape(course_url, quote=True)
    subject = f"Enrolled in {course_title}"
    html_body = (
        f"<p>Hi {safe_name},</p>"
        f"<p>You are now enrolled in <strong>{safe_course}</strong> on TechSphere Portal.</p>"
        f'<p><a href="{safe_url}">Start Learning</a></p>'
    )
    text_body = (
        f"Hi {full_name},\n\n"
        f"You are now enrolled in {course_title} on TechSphere Portal.\n\n"
        f"Start learning: {course_url}\n"
    )
    return RenderedEmail(subject=subject, html_body=html_body, text_body=text_body)
