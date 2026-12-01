from datetime import date, datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import CITEXT
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class CandidateProfile(TimestampMixin, Base):
    """Structured candidate profile linked 1:1 with a user account."""

    __tablename__ = "candidate_profiles"
    __table_args__ = (
        CheckConstraint(
            "years_of_experience IS NULL OR years_of_experience >= 0",
            name="years_exp_non_negative",
        ),
        CheckConstraint(
            "expected_salary_min IS NULL OR expected_salary_min >= 0",
            name="salary_min_non_negative",
        ),
        CheckConstraint(
            "expected_salary_max IS NULL OR expected_salary_max >= 0",
            name="salary_max_non_negative",
        ),
        CheckConstraint(
            "expected_salary_min IS NULL OR expected_salary_max IS NULL "
            "OR expected_salary_max >= expected_salary_min",
            name="salary_range_valid",
        ),
        CheckConstraint(
            "preferred_job_type IS NULL OR preferred_job_type IN "
            "('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'FREELANCE')",
            name="preferred_job_type_valid",
        ),
        CheckConstraint(
            "profile_completeness >= 0 AND profile_completeness <= 100",
            name="profile_completeness_range",
        ),
    )

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    headline: Mapped[str | None] = mapped_column(String(200), nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    location: Mapped[str | None] = mapped_column(String(150), nullable=True)
    years_of_experience: Mapped[int | None] = mapped_column(Integer, nullable=True)
    expected_salary_min: Mapped[int | None] = mapped_column(Integer, nullable=True)
    expected_salary_max: Mapped[int | None] = mapped_column(Integer, nullable=True)
    preferred_job_type: Mapped[str | None] = mapped_column(String(40), nullable=True)
    linkedin_url: Mapped[str | None] = mapped_column(String(300), nullable=True)
    portfolio_url: Mapped[str | None] = mapped_column(String(300), nullable=True)
    is_open_to_work: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    profile_completeness: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    educations: Mapped[list["CandidateEducation"]] = relationship(
        back_populates="profile",
        cascade="all, delete-orphan",
        order_by="CandidateEducation.start_date.desc()",
        lazy="raise",
    )
    experiences: Mapped[list["CandidateExperience"]] = relationship(
        back_populates="profile",
        cascade="all, delete-orphan",
        order_by="CandidateExperience.start_date.desc()",
        lazy="raise",
    )
    skills: Mapped[list["CandidateSkill"]] = relationship(
        back_populates="profile",
        cascade="all, delete-orphan",
        lazy="raise",
    )


class CandidateEducation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Candidate academic history entry."""

    __tablename__ = "candidate_educations"
    __table_args__ = (
        Index("ix_candidate_educations_candidate_start", "candidate_id", text("start_date DESC")),
    )

    candidate_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("candidate_profiles.user_id", ondelete="CASCADE"),
        nullable=False,
    )
    institution: Mapped[str] = mapped_column(String(200), nullable=False)
    degree: Mapped[str] = mapped_column(String(150), nullable=False)
    field_of_study: Mapped[str | None] = mapped_column(String(150), nullable=True)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_current: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    profile: Mapped[CandidateProfile] = relationship(back_populates="educations", lazy="raise")


class CandidateExperience(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Candidate work experience entry."""

    __tablename__ = "candidate_experiences"
    __table_args__ = (
        Index("ix_candidate_experiences_candidate_start", "candidate_id", text("start_date DESC")),
    )

    candidate_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("candidate_profiles.user_id", ondelete="CASCADE"),
        nullable=False,
    )
    company_name: Mapped[str] = mapped_column(String(200), nullable=False)
    job_title: Mapped[str] = mapped_column(String(150), nullable=False)
    location: Mapped[str | None] = mapped_column(String(150), nullable=True)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_current: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    profile: Mapped[CandidateProfile] = relationship(back_populates="experiences", lazy="raise")


class Skill(UUIDPrimaryKeyMixin, Base):
    """Canonical platform skill taxonomy."""

    __tablename__ = "skills"

    name: Mapped[str] = mapped_column(CITEXT(), nullable=False, unique=True)
    slug: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class CandidateSkill(Base):
    """Join table linking candidate profiles to canonical skills."""

    __tablename__ = "candidate_skills"

    candidate_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("candidate_profiles.user_id", ondelete="CASCADE"),
        primary_key=True,
    )
    skill_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("skills.id", ondelete="CASCADE"),
        primary_key=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    profile: Mapped[CandidateProfile] = relationship(back_populates="skills", lazy="raise")
    skill: Mapped[Skill] = relationship(lazy="raise")


class ConsentRecord(UUIDPrimaryKeyMixin, Base):
    """Append-only log of explicit, versioned user privacy & outreach consents."""

    __tablename__ = "consent_records"
    __table_args__ = (
        CheckConstraint(
            "consent_type IN ('RECRUITMENT_OUTREACH', 'PRIVACY_POLICY', 'TERMS_OF_SERVICE')",
            name="consent_type_valid",
        ),
        Index(
            "ix_consent_records_user_type_created",
            "user_id",
            "consent_type",
            text("created_at DESC"),
        ),
    )

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    consent_type: Mapped[str] = mapped_column(String(50), nullable=False)
    policy_version: Mapped[str] = mapped_column(String(50), nullable=False)
    granted: Mapped[bool] = mapped_column(Boolean, nullable=False)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
