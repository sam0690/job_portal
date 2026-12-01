from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class CompanySummary(BaseModel):
    """Public/compact company representation embedded in job listings."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    industry: str | None
    location: str | None
    logo_url: str | None = None


class CompanyOpenJobItem(BaseModel):
    """Compact open job summary shown on public company profile pages."""

    id: UUID
    slug: str
    title: str
    location: str | None
    work_mode: str
    job_type: str
    experience_level: str
    salary_min: Decimal | None
    salary_max: Decimal | None
    salary_currency: str
    is_salary_visible: bool
    is_featured: bool
    published_at: datetime | None


class CompanyPublicDetail(CompanySummary):
    """Public company profile with description, website, and active open jobs."""

    website_url: str | None
    description: str | None
    open_jobs: list[CompanyOpenJobItem] = Field(default_factory=list)


class AdminCompanyResponse(CompanySummary):
    """Full company record returned to admin staff."""

    website_url: str | None
    description: str | None
    logo_file_id: UUID | None
    created_at: datetime
    updated_at: datetime


class CompanyCreateRequest(BaseModel):
    """Payload to create a new hiring company."""

    name: str = Field(min_length=2, max_length=200)
    industry: str | None = Field(default=None, max_length=120)
    website_url: HttpUrl | None = None
    location: str | None = Field(default=None, max_length=150)
    description: str | None = Field(default=None, max_length=5000)


class CompanyUpdateRequest(BaseModel):
    """Payload to partially update a hiring company."""

    name: str | None = Field(default=None, min_length=2, max_length=200)
    industry: str | None = Field(default=None, max_length=120)
    website_url: HttpUrl | None = None
    location: str | None = Field(default=None, max_length=150)
    description: str | None = Field(default=None, max_length=5000)


class CompanyLogoUploadIntentRequest(BaseModel):
    """Request a presigned B2 PUT URL for uploading a company logo."""

    filename: str = Field(min_length=1, max_length=255)
    content_type: str = Field(min_length=1, max_length=120)
    size_bytes: int = Field(gt=0)


class CompanyLogoUploadIntentResponse(BaseModel):
    """Presigned PUT URL and file ID for direct-to-B2 logo upload."""

    file_id: UUID
    upload_url: str
    storage_key: str
    expires_in_seconds: int
