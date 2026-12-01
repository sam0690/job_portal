from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.modules.applications.state_machine import ALL_APPLICATION_STATUSES, ApplicationStatus
from app.modules.documents.models import CandidateCV
from app.modules.jobs.models import Job
from app.modules.users.models import User

_STATUS_CHECK_SQL = ", ".join(f"'{s}'" for s in ALL_APPLICATION_STATUSES)


class JobApplication(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Candidate job application with pinned CV snapshot and hiring stage."""

    __tablename__ = "job_applications"
    __table_args__ = (
        CheckConstraint(
            f"status IN ({_STATUS_CHECK_SQL})",
            name="status_valid",
        ),
        UniqueConstraint("job_id", "candidate_id", name="uq_job_applications_job_candidate"),
        Index(
            "ix_job_applications_job_status",
            "job_id",
            "status",
            text("created_at DESC"),
        ),
        Index(
            "ix_job_applications_candidate_created",
            "candidate_id",
            text("created_at DESC"),
        ),
    )

    job_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("jobs.id", ondelete="CASCADE"),
        nullable=False,
    )
    candidate_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    cv_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("candidate_cvs.id", ondelete="RESTRICT"),
        nullable=False,
    )
    cover_letter: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default=ApplicationStatus.SUBMITTED.value,
        server_default=ApplicationStatus.SUBMITTED.value,
    )
    internal_notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    job: Mapped[Job] = relationship(lazy="raise")
    candidate: Mapped[User] = relationship(foreign_keys=[candidate_id], lazy="raise")
    cv: Mapped[CandidateCV] = relationship(lazy="raise")
    history: Mapped[list["ApplicationStatusHistory"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="ApplicationStatusHistory.created_at.asc()",
        lazy="raise",
    )


class ApplicationStatusHistory(UUIDPrimaryKeyMixin, Base):
    """Append-only audit trail of job application status transitions."""

    __tablename__ = "application_status_history"
    __table_args__ = (
        CheckConstraint(
            f"to_status IN ({_STATUS_CHECK_SQL})",
            name="to_status_valid",
        ),
        Index(
            "ix_app_status_history_app_created",
            "application_id",
            text("created_at ASC"),
        ),
    )

    application_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("job_applications.id", ondelete="CASCADE"),
        nullable=False,
    )
    from_status: Mapped[str | None] = mapped_column(String(30), nullable=True)
    to_status: Mapped[str] = mapped_column(String(30), nullable=False)
    changed_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    application: Mapped[JobApplication] = relationship(back_populates="history", lazy="raise")
    actor: Mapped[User | None] = relationship(foreign_keys=[changed_by], lazy="raise")
