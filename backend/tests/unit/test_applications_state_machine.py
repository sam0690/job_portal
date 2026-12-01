import pytest

from app.core.exceptions import ValidationAppError
from app.modules.applications.state_machine import (
    ApplicationStatus,
    validate_admin_status_transition,
    validate_candidate_withdrawal,
)


def test_valid_admin_transitions() -> None:
    validate_admin_status_transition(
        ApplicationStatus.SUBMITTED.value, ApplicationStatus.UNDER_REVIEW.value
    )
    validate_admin_status_transition(
        ApplicationStatus.UNDER_REVIEW.value, ApplicationStatus.SHORTLISTED.value
    )
    validate_admin_status_transition(
        ApplicationStatus.SHORTLISTED.value, ApplicationStatus.INTERVIEW.value
    )
    validate_admin_status_transition(
        ApplicationStatus.INTERVIEW.value, ApplicationStatus.OFFERED.value
    )
    validate_admin_status_transition(ApplicationStatus.OFFERED.value, ApplicationStatus.HIRED.value)


def test_invalid_admin_transitions_raise() -> None:
    with pytest.raises(ValidationAppError):
        validate_admin_status_transition(
            ApplicationStatus.SUBMITTED.value, ApplicationStatus.SUBMITTED.value
        )
    with pytest.raises(ValidationAppError):
        validate_admin_status_transition(
            ApplicationStatus.HIRED.value, ApplicationStatus.REJECTED.value
        )
    with pytest.raises(ValidationAppError):
        validate_admin_status_transition(
            ApplicationStatus.WITHDRAWN.value, ApplicationStatus.UNDER_REVIEW.value
        )
    with pytest.raises(ValidationAppError):
        validate_admin_status_transition(
            ApplicationStatus.OFFERED.value, ApplicationStatus.UNDER_REVIEW.value
        )


def test_candidate_withdrawal_rules() -> None:
    validate_candidate_withdrawal(ApplicationStatus.SUBMITTED.value)
    validate_candidate_withdrawal(ApplicationStatus.INTERVIEW.value)

    with pytest.raises(ValidationAppError):
        validate_candidate_withdrawal(ApplicationStatus.WITHDRAWN.value)
    with pytest.raises(ValidationAppError):
        validate_candidate_withdrawal(ApplicationStatus.HIRED.value)
    with pytest.raises(ValidationAppError):
        validate_candidate_withdrawal(ApplicationStatus.REJECTED.value)
