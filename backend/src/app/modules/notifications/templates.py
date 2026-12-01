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
