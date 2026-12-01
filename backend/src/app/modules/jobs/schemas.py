from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.companies.schemas import CompanySummary

WorkModeLiteral = Literal["ONSITE", "REMOTE", "HYBRID"]
JobTypeLiteral = Literal["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "FREELANCE"]
ExperienceLevelLiteral = Literal["ENTRY", "MID", "SENIOR", "LEAD"]
JobStatusLiteral = Literal["DRAFT", "SCHEDULED", "PUBLISHED", "EXPIRED", "ARCHIVED"]


class JobCategoryResponse(BaseModel):
    """Job category taxonomy item."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    parent_id: UUID | None = None


class JobSkillItem(BaseModel):
    """Skill attached to a job posting."""

    id: UUID
    name: str
    slug: str


class JobSummary(BaseModel):
    """Public/admin job summary card payload."""

    id: UUID
    slug: str
    title: str
    company: CompanySummary
    category: JobCategoryResponse | None
    location: str | None
    work_mode: str
    job_type: str
    experience_level: str
    salary_min: Decimal | None
    salary_max: Decimal | None
    salary_currency: str
    is_salary_visible: bool
    is_featured: bool
    status: str
    published_at: datetime | None
    expires_at: datetime | None


class JobDetail(JobSummary):
    """Public job detail payload including sanitized HTML and skills."""

    description_html: str
    requirements_html: str | None
    responsibilities_html: str | None
    skills: list[str] = Field(default_factory=list)
    skill_items: list[JobSkillItem] = Field(default_factory=list)
    views_count: int = 0
    is_saved: bool = False


class AdminJobResponse(JobDetail):
    """Admin job representation with audit metadata and counters."""

    created_by: UUID | None
    applications_count: int
    created_at: datetime
    updated_at: datetime


class JobCreateRequest(BaseModel):
    """Payload to create a new job posting."""

    title: str = Field(min_length=3, max_length=200)
    company_id: UUID
    category_id: UUID | None = None
    description_html: str = Field(min_length=10, max_length=50000)
    requirements_html: str | None = Field(default=None, max_length=50000)
    responsibilities_html: str | None = Field(default=None, max_length=50000)
    location: str | None = Field(default=None, max_length=150)
    work_mode: WorkModeLiteral
    job_type: JobTypeLiteral
    experience_level: ExperienceLevelLiteral
    salary_min: Decimal | None = Field(default=None, ge=0)
    salary_max: Decimal | None = Field(default=None, ge=0)
    salary_currency: str = Field(default="NPR", min_length=3, max_length=3)
    is_salary_visible: bool = False
    is_featured: bool = False
    skill_ids: list[UUID] = Field(default_factory=list)
    status: Literal["DRAFT", "SCHEDULED", "PUBLISHED"] = "DRAFT"
    published_at: datetime | None = None
    expires_at: datetime | None = None

    @model_validator(mode="after")
    def validate_salary_range(self) -> "JobCreateRequest":
        if (
            self.salary_min is not None
            and self.salary_max is not None
            and self.salary_max < self.salary_min
        ):
            raise ValueError("salary_max must be greater than or equal to salary_min")
        return self


class JobUpdateRequest(BaseModel):
    """Payload to partially update a job posting."""

    title: str | None = Field(default=None, min_length=3, max_length=200)
    company_id: UUID | None = None
    category_id: UUID | None = None
    description_html: str | None = Field(default=None, min_length=10, max_length=50000)
    requirements_html: str | None = Field(default=None, max_length=50000)
    responsibilities_html: str | None = Field(default=None, max_length=50000)
    location: str | None = Field(default=None, max_length=150)
    work_mode: WorkModeLiteral | None = None
    job_type: JobTypeLiteral | None = None
    experience_level: ExperienceLevelLiteral | None = None
    salary_min: Decimal | None = Field(default=None, ge=0)
    salary_max: Decimal | None = Field(default=None, ge=0)
    salary_currency: str | None = Field(default=None, min_length=3, max_length=3)
    is_salary_visible: bool | None = None
    is_featured: bool | None = None
    skill_ids: list[UUID] | None = None
    published_at: datetime | None = None
    expires_at: datetime | None = None


class JobTransitionRequest(BaseModel):
    """Payload to transition a job's lifecycle status."""

    status: JobStatusLiteral
    published_at: datetime | None = None
    expires_at: datetime | None = None
