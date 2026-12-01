from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

CourseLevel = Literal["BEGINNER", "INTERMEDIATE", "ADVANCED"]
LessonContentType = Literal["TEXT", "VIDEO"]


class CourseResourceSummary(BaseModel):
    """Public or student-visible metadata for a downloadable course PDF resource."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    original_filename: str
    size_bytes: int
    sort_order: int


class CourseLessonSummary(BaseModel):
    """Public curriculum lesson metadata (omits gated content_html)."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    content_type: LessonContentType
    duration_minutes: int | None
    is_preview: bool
    sort_order: int
    resources_count: int = 0


class CourseModuleSummary(BaseModel):
    """Public curriculum module with ordered lesson summaries."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    description: str | None
    sort_order: int
    lessons: list[CourseLessonSummary]


class CourseSummary(BaseModel):
    """Course card representation for catalog and admin lists."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    slug: str
    title: str
    subtitle: str | None
    category: str | None
    level: str | None
    instructor_name: str
    price_npr: Decimal
    currency: str
    is_free: bool
    thumbnail_url: str | None
    lessons_count: int
    is_published: bool
    published_at: datetime | None = None


class CourseDetail(CourseSummary):
    """Public course detail including sanitized description, instructor bio, and curriculum."""

    instructor_bio: str | None
    description_html: str
    modules: list[CourseModuleSummary]


class CourseLessonContentResponse(BaseModel):
    """Lesson content payload returned for preview lessons or actively enrolled students."""

    id: UUID
    module_id: UUID
    course_id: UUID
    course_slug: str
    title: str
    content_type: LessonContentType
    content_html: str
    media_url: str | None
    media_provider: str | None
    duration_minutes: int | None
    is_preview: bool
    resources: list[CourseResourceSummary]


class AdminLessonDetail(BaseModel):
    """Full lesson representation for admin curriculum builder."""

    id: UUID
    module_id: UUID
    title: str
    content_type: LessonContentType
    content_html: str
    media_url: str | None
    media_provider: str | None
    duration_minutes: int | None
    is_preview: bool
    sort_order: int
    resources: list[CourseResourceSummary]
    created_at: datetime
    updated_at: datetime


class AdminModuleDetail(BaseModel):
    """Full module representation for admin curriculum builder."""

    id: UUID
    course_id: UUID
    title: str
    description: str | None
    sort_order: int
    lessons: list[AdminLessonDetail]
    created_at: datetime
    updated_at: datetime


class AdminCourseDetail(CourseSummary):
    """Full course representation for admin editing."""

    instructor_bio: str | None
    description_html: str
    thumbnail_file_id: UUID | None
    modules: list[AdminModuleDetail]
    created_at: datetime
    updated_at: datetime


class CourseCreateRequest(BaseModel):
    """Admin payload to create a new course."""

    title: str = Field(min_length=3, max_length=255)
    slug: str | None = Field(default=None, min_length=2, max_length=200)
    subtitle: str | None = Field(default=None, max_length=500)
    category: str | None = Field(default=None, max_length=100)
    level: CourseLevel | None = None
    instructor_name: str = Field(min_length=2, max_length=200)
    instructor_bio: str | None = Field(default=None, max_length=4000)
    description_html: str = Field(default="")
    is_free: bool = True
    price_npr: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0.00"), max_digits=12, decimal_places=2
    )

    @model_validator(mode="after")
    def validate_pricing(self) -> "CourseCreateRequest":
        if self.is_free and self.price_npr != Decimal("0.00"):
            raise ValueError("Free courses must have price_npr equal to 0.00")
        if not self.is_free and self.price_npr <= Decimal("0.00"):
            raise ValueError("Paid courses must have price_npr greater than 0.00")
        return self


class CourseUpdateRequest(BaseModel):
    """Admin payload to update course metadata, pricing, or publication state."""

    title: str | None = Field(default=None, min_length=3, max_length=255)
    subtitle: str | None = Field(default=None, max_length=500)
    category: str | None = Field(default=None, max_length=100)
    level: CourseLevel | None = None
    instructor_name: str | None = Field(default=None, min_length=2, max_length=200)
    instructor_bio: str | None = Field(default=None, max_length=4000)
    description_html: str | None = None
    is_free: bool | None = None
    price_npr: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=12, decimal_places=2
    )
    is_published: bool | None = None


class CourseModuleCreateRequest(BaseModel):
    """Admin payload to create a course module."""

    title: str = Field(min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=2000)
    sort_order: int = Field(default=0, ge=0)


class CourseModuleUpdateRequest(BaseModel):
    """Admin payload to update a course module."""

    title: str | None = Field(default=None, min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=2000)
    sort_order: int | None = Field(default=None, ge=0)


class CourseLessonCreateRequest(BaseModel):
    """Admin payload to create a lesson inside a module."""

    title: str = Field(min_length=2, max_length=255)
    content_type: LessonContentType = "TEXT"
    content_html: str = Field(default="")
    media_url: str | None = Field(default=None, max_length=1000)
    media_provider: str | None = Field(default=None, max_length=50)
    duration_minutes: int | None = Field(default=None, ge=0, le=1440)
    is_preview: bool = False
    sort_order: int = Field(default=0, ge=0)


class CourseLessonUpdateRequest(BaseModel):
    """Admin payload to update an existing lesson."""

    title: str | None = Field(default=None, min_length=2, max_length=255)
    content_type: LessonContentType | None = None
    content_html: str | None = None
    media_url: str | None = Field(default=None, max_length=1000)
    media_provider: str | None = Field(default=None, max_length=50)
    duration_minutes: int | None = Field(default=None, ge=0, le=1440)
    is_preview: bool | None = None
    sort_order: int | None = Field(default=None, ge=0)


class CourseThumbnailUploadIntentRequest(BaseModel):
    """Request presigned PUT URL for a course thumbnail image."""

    filename: str = Field(min_length=1, max_length=255)
    content_type: Literal["image/png", "image/jpeg", "image/webp"]
    size_bytes: int = Field(gt=0)


class CourseThumbnailConfirmRequest(BaseModel):
    """Confirm uploaded course thumbnail in Backblaze B2."""

    file_id: UUID


class CourseResourceUploadIntentRequest(BaseModel):
    """Request presigned PUT URL for a private PDF lesson resource."""

    filename: str = Field(min_length=1, max_length=255)
    content_type: Literal["application/pdf"] = "application/pdf"
    size_bytes: int = Field(gt=0)


class CourseResourceConfirmRequest(BaseModel):
    """Confirm uploaded private PDF and attach it to the lesson."""

    file_id: UUID
    title: str = Field(min_length=1, max_length=255)
    sort_order: int = Field(default=0, ge=0)


class CourseUploadIntentResponse(BaseModel):
    """Presigned B2 PUT upload intent returned to admin client."""

    file_id: UUID
    upload_url: str
    storage_key: str
    expires_in_seconds: int


class CourseResourceDownloadResponse(BaseModel):
    """Short-lived presigned GET URL for an enrolled student's course PDF download."""

    download_url: str
    expires_in: int
    filename: str
