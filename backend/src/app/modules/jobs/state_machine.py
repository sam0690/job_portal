from datetime import UTC, datetime
from enum import StrEnum

from app.core.exceptions import ValidationAppError


class JobStatus(StrEnum):
    """Canonical lifecycle statuses for job postings."""

    DRAFT = "DRAFT"
    SCHEDULED = "SCHEDULED"
    PUBLISHED = "PUBLISHED"
    EXPIRED = "EXPIRED"
    ARCHIVED = "ARCHIVED"


ALLOWED_JOB_TRANSITIONS: dict[str, frozenset[str]] = {
    JobStatus.DRAFT.value: frozenset(
        {JobStatus.PUBLISHED.value, JobStatus.SCHEDULED.value, JobStatus.ARCHIVED.value}
    ),
    JobStatus.SCHEDULED.value: frozenset(
        {JobStatus.DRAFT.value, JobStatus.PUBLISHED.value, JobStatus.ARCHIVED.value}
    ),
    JobStatus.PUBLISHED.value: frozenset(
        {JobStatus.EXPIRED.value, JobStatus.ARCHIVED.value, JobStatus.DRAFT.value}
    ),
    JobStatus.EXPIRED.value: frozenset({JobStatus.PUBLISHED.value, JobStatus.ARCHIVED.value}),
    JobStatus.ARCHIVED.value: frozenset({JobStatus.DRAFT.value}),
}


def validate_job_transition(
    current_status: str,
    target_status: str,
    *,
    published_at: datetime | None,
    expires_at: datetime | None,
    now: datetime | None = None,
) -> tuple[datetime | None, datetime | None]:
    """Validate a job lifecycle transition and resolve effective timestamps."""
    clock = now or datetime.now(UTC)

    if current_status == target_status:
        raise ValidationAppError(
            f"Job is already in status {current_status}",
            code="JOB_ALREADY_IN_STATUS",
        )

    allowed = ALLOWED_JOB_TRANSITIONS.get(current_status, frozenset())
    if target_status not in allowed:
        raise ValidationAppError(
            f"Cannot transition job from {current_status} to {target_status}",
            code="INVALID_JOB_TRANSITION",
            details={"from_status": current_status, "to_status": target_status},
        )

    resolved_published_at = published_at
    resolved_expires_at = expires_at

    if target_status == JobStatus.SCHEDULED.value:
        if resolved_published_at is None or resolved_published_at <= clock:
            raise ValidationAppError(
                "Scheduled jobs require a future published_at timestamp",
                code="INVALID_SCHEDULE_TIME",
            )
    elif target_status == JobStatus.PUBLISHED.value:
        if resolved_published_at is None or current_status == JobStatus.SCHEDULED.value:
            resolved_published_at = clock
        if resolved_expires_at is not None and resolved_expires_at <= clock:
            raise ValidationAppError(
                "expires_at must be in the future when publishing a job",
                code="INVALID_EXPIRES_AT",
            )
    elif target_status == JobStatus.EXPIRED.value:
        resolved_expires_at = resolved_expires_at or clock

    if (
        resolved_published_at is not None
        and resolved_expires_at is not None
        and resolved_expires_at <= resolved_published_at
    ):
        raise ValidationAppError(
            "expires_at must be later than published_at",
            code="INVALID_EXPIRES_AT",
        )

    return resolved_published_at, resolved_expires_at
