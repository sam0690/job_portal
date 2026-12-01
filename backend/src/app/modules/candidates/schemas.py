from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

PreferredJobType = Literal[
    "FULL_TIME",
    "PART_TIME",
    "CONTRACT",
    "INTERNSHIP",
    "FREELANCE",
]
ConsentType = Literal[
    "RECRUITMENT_OUTREACH",
    "PRIVACY_POLICY",
    "TERMS_OF_SERVICE",
]


class SkillResponse(BaseModel):
    """Canonical skill entry."""

    id: UUID
    name: str
    slug: str


class EducationResponse(BaseModel):
    """Candidate education history entry."""

    id: UUID
    institution: str
    degree: str
    field_of_study: str | None
    start_date: date
    end_date: date | None
    is_current: bool
    description: str | None
    created_at: datetime
    updated_at: datetime


class EducationCreateRequest(BaseModel):
    """Create or update payload for candidate education."""

    institution: str = Field(min_length=1, max_length=200)
    degree: str = Field(min_length=1, max_length=150)
    field_of_study: str | None = Field(default=None, max_length=150)
    start_date: date
    end_date: date | None = None
    is_current: bool = False
    description: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def validate_dates(self) -> "EducationCreateRequest":
        if not self.is_current and self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("end_date cannot be earlier than start_date")
        if self.is_current:
            self.end_date = None
        return self


class ExperienceResponse(BaseModel):
    """Candidate work experience history entry."""

    id: UUID
    company_name: str
    job_title: str
    location: str | None
    start_date: date
    end_date: date | None
    is_current: bool
    description: str | None
    created_at: datetime
    updated_at: datetime


class ExperienceCreateRequest(BaseModel):
    """Create or update payload for candidate work experience."""

    company_name: str = Field(min_length=1, max_length=200)
    job_title: str = Field(min_length=1, max_length=150)
    location: str | None = Field(default=None, max_length=150)
    start_date: date
    end_date: date | None = None
    is_current: bool = False
    description: str | None = Field(default=None, max_length=4000)

    @model_validator(mode="after")
    def validate_dates(self) -> "ExperienceCreateRequest":
        if not self.is_current and self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("end_date cannot be earlier than start_date")
        if self.is_current:
            self.end_date = None
        return self


class CandidateProfileUpdateRequest(BaseModel):
    """Update payload for candidate structured profile."""

    headline: str | None = Field(default=None, max_length=200)
    summary: str | None = Field(default=None, max_length=5000)
    location: str | None = Field(default=None, max_length=150)
    years_of_experience: int | None = Field(default=None, ge=0, le=70)
    expected_salary_min: int | None = Field(default=None, ge=0)
    expected_salary_max: int | None = Field(default=None, ge=0)
    preferred_job_type: PreferredJobType | None = None
    linkedin_url: str | None = Field(default=None, max_length=300)
    portfolio_url: str | None = Field(default=None, max_length=300)
    is_open_to_work: bool = True

    @model_validator(mode="after")
    def validate_profile(self) -> "CandidateProfileUpdateRequest":
        if (
            self.expected_salary_min is not None
            and self.expected_salary_max is not None
            and self.expected_salary_max < self.expected_salary_min
        ):
            raise ValueError("expected_salary_max must be >= expected_salary_min")
        for url_field in ("linkedin_url", "portfolio_url"):
            val = getattr(self, url_field)
            if val is not None and val.strip():
                cleaned = val.strip()
                if not cleaned.startswith(("http://", "https://")):
                    raise ValueError(f"{url_field} must start with http:// or https://")
                setattr(self, url_field, cleaned)
            else:
                setattr(self, url_field, None)
        return self


class CandidateProfileResponse(BaseModel):
    """Full candidate profile with educations, experiences, and skills."""

    user_id: UUID
    headline: str | None
    summary: str | None
    location: str | None
    years_of_experience: int | None
    expected_salary_min: int | None
    expected_salary_max: int | None
    preferred_job_type: str | None
    linkedin_url: str | None
    portfolio_url: str | None
    is_open_to_work: bool
    profile_completeness: int
    educations: list[EducationResponse]
    experiences: list[ExperienceResponse]
    skills: list[SkillResponse]
    created_at: datetime
    updated_at: datetime


class CandidateSkillsUpdateRequest(BaseModel):
    """Replace candidate's skill list with canonical skill IDs."""

    skill_ids: list[UUID] = Field(max_length=50)


class ConsentUpdateRequest(BaseModel):
    """Record a new explicit consent decision."""

    consent_type: ConsentType
    granted: bool
    policy_version: str | None = Field(default=None, min_length=1, max_length=50)


class ConsentRecordResponse(BaseModel):
    """Append-only consent record item."""

    id: UUID
    consent_type: str
    policy_version: str
    granted: bool
    created_at: datetime


class ConsentSummaryResponse(BaseModel):
    """Current consent state per type along with full versioned history."""

    recruitment_outreach: bool
    privacy_policy: bool
    terms_of_service: bool
    latest: dict[str, ConsentRecordResponse | None]
    history: list[ConsentRecordResponse]


class AccountDeleteRequest(BaseModel):
    """Password confirmation required before permanent account anonymization."""

    password: str = Field(min_length=1, max_length=128)


class AdminCandidateCVItem(BaseModel):
    """Verified CV metadata exposed to authorized admins in the talent pool."""

    id: UUID
    title: str
    version_number: int
    is_default: bool
    original_filename: str
    size_bytes: int
    created_at: datetime


class AdminCandidateSummary(BaseModel):
    """Consent-filtered talent pool summary item for admin review."""

    user_id: UUID
    full_name: str
    email: str
    headline: str | None
    location: str | None
    years_of_experience: int | None
    preferred_job_type: str | None
    is_open_to_work: bool
    profile_completeness: int
    skills: list[SkillResponse]
    default_cv_id: UUID | None
    consent_granted_at: datetime


class AdminCandidateDetail(AdminCandidateSummary):
    """Full consent-filtered candidate profile and active CVs for admin review."""

    summary: str | None
    expected_salary_min: int | None
    expected_salary_max: int | None
    linkedin_url: str | None
    portfolio_url: str | None
    educations: list[EducationResponse]
    experiences: list[ExperienceResponse]
    cvs: list[AdminCandidateCVItem]
