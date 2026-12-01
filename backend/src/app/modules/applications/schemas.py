from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.modules.applications.state_machine import ApplicationStatus


class ApplicationCreateRequest(BaseModel):
    """Candidate request to submit a job application using a verified CV."""

    job_id: UUID
    cv_id: UUID
    cover_letter: str | None = Field(default=None, max_length=5000)


class ApplicationStatusHistoryResponse(BaseModel):
    """Immutable status transition entry."""

    id: UUID
    from_status: str | None
    to_status: str
    changed_by: UUID | None
    changed_by_name: str | None
    note: str | None
    created_at: datetime


class CandidateApplicationResponse(BaseModel):
    """Candidate-facing summary of a submitted job application."""

    id: UUID
    job_id: UUID
    job_title: str
    job_slug: str
    company_name: str
    cv_id: UUID
    cv_title: str
    status: str
    cover_letter: str | None
    created_at: datetime
    updated_at: datetime


class CandidateApplicationDetailResponse(CandidateApplicationResponse):
    """Candidate-facing application detail including status transition timeline."""

    history: list[ApplicationStatusHistoryResponse]


class AdminApplicationResponse(BaseModel):
    """Admin-facing applicant pipeline item."""

    id: UUID
    job_id: UUID
    job_title: str
    job_slug: str
    company_name: str
    candidate_id: UUID
    candidate_name: str
    candidate_email: str
    cv_id: UUID
    cv_title: str
    cv_is_deleted: bool
    status: str
    cover_letter: str | None
    internal_notes: str | None
    created_at: datetime
    updated_at: datetime


class AdminApplicationDetailResponse(AdminApplicationResponse):
    """Admin-facing application detail including full status history."""

    history: list[ApplicationStatusHistoryResponse]


class AdminApplicationStatusUpdateRequest(BaseModel):
    """Admin request to transition an application to a new hiring stage."""

    status: ApplicationStatus
    note: str | None = Field(default=None, max_length=2000)
    internal_notes: str | None = Field(default=None, max_length=5000)


class AdminApplicationNotesUpdateRequest(BaseModel):
    """Admin request to update internal recruiter notes on an application."""

    internal_notes: str | None = Field(default=None, max_length=5000)
