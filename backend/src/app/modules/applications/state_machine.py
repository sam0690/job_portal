from enum import StrEnum

from app.core.exceptions import ValidationAppError


class ApplicationStatus(StrEnum):
    """Canonical lifecycle statuses for job applications."""

    SUBMITTED = "SUBMITTED"
    UNDER_REVIEW = "UNDER_REVIEW"
    SHORTLISTED = "SHORTLISTED"
    INTERVIEW = "INTERVIEW"
    OFFERED = "OFFERED"
    HIRED = "HIRED"
    REJECTED = "REJECTED"
    WITHDRAWN = "WITHDRAWN"


ALL_APPLICATION_STATUSES: tuple[str, ...] = tuple(status.value for status in ApplicationStatus)

ALLOWED_ADMIN_TRANSITIONS: dict[str, frozenset[str]] = {
    ApplicationStatus.SUBMITTED.value: frozenset(
        {
            ApplicationStatus.UNDER_REVIEW.value,
            ApplicationStatus.SHORTLISTED.value,
            ApplicationStatus.INTERVIEW.value,
            ApplicationStatus.OFFERED.value,
            ApplicationStatus.HIRED.value,
            ApplicationStatus.REJECTED.value,
        }
    ),
    ApplicationStatus.UNDER_REVIEW.value: frozenset(
        {
            ApplicationStatus.SHORTLISTED.value,
            ApplicationStatus.INTERVIEW.value,
            ApplicationStatus.OFFERED.value,
            ApplicationStatus.HIRED.value,
            ApplicationStatus.REJECTED.value,
        }
    ),
    ApplicationStatus.SHORTLISTED.value: frozenset(
        {
            ApplicationStatus.UNDER_REVIEW.value,
            ApplicationStatus.INTERVIEW.value,
            ApplicationStatus.OFFERED.value,
            ApplicationStatus.HIRED.value,
            ApplicationStatus.REJECTED.value,
        }
    ),
    ApplicationStatus.INTERVIEW.value: frozenset(
        {
            ApplicationStatus.SHORTLISTED.value,
            ApplicationStatus.OFFERED.value,
            ApplicationStatus.HIRED.value,
            ApplicationStatus.REJECTED.value,
        }
    ),
    ApplicationStatus.OFFERED.value: frozenset(
        {
            ApplicationStatus.HIRED.value,
            ApplicationStatus.REJECTED.value,
        }
    ),
    ApplicationStatus.HIRED.value: frozenset(),
    ApplicationStatus.REJECTED.value: frozenset(),
    ApplicationStatus.WITHDRAWN.value: frozenset(),
}

WITHDRAWABLE_STATUSES: frozenset[str] = frozenset(
    {
        ApplicationStatus.SUBMITTED.value,
        ApplicationStatus.UNDER_REVIEW.value,
        ApplicationStatus.SHORTLISTED.value,
        ApplicationStatus.INTERVIEW.value,
        ApplicationStatus.OFFERED.value,
    }
)


def validate_admin_status_transition(current_status: str, target_status: str) -> None:
    """Validate an admin-initiated application status transition."""
    if current_status == target_status:
        raise ValidationAppError(
            f"Application is already in status {current_status}",
            code="APPLICATION_ALREADY_IN_STATUS",
        )

    allowed = ALLOWED_ADMIN_TRANSITIONS.get(current_status, frozenset())
    if target_status not in allowed:
        raise ValidationAppError(
            f"Cannot transition application from {current_status} to {target_status}",
            code="INVALID_APPLICATION_TRANSITION",
            details={"from_status": current_status, "to_status": target_status},
        )


def validate_candidate_withdrawal(current_status: str) -> None:
    """Validate that a candidate can withdraw an application in its current status."""
    if current_status == ApplicationStatus.WITHDRAWN.value:
        raise ValidationAppError(
            "Application has already been withdrawn",
            code="APPLICATION_ALREADY_WITHDRAWN",
        )
    if current_status not in WITHDRAWABLE_STATUSES:
        raise ValidationAppError(
            f"Cannot withdraw application in status {current_status}",
            code="APPLICATION_CANNOT_WITHDRAW",
            details={"current_status": current_status},
        )
