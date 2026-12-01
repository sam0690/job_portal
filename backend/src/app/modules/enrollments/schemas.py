from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from app.modules.courses.schemas import CourseDetail

EnrollmentStatus = Literal["ACTIVE", "REVOKED"]


class EnrollmentItem(BaseModel):
    """Student course enrollment summary."""

    id: UUID
    course_id: UUID
    course_slug: str
    course_title: str
    instructor_name: str
    thumbnail_url: str | None
    lessons_count: int
    status: EnrollmentStatus
    progress_percent: int
    enrolled_at: datetime
    completed_at: datetime | None = None


class LearningCourseResponse(BaseModel):
    """Bootstrap payload for the student learning player."""

    enrollment: EnrollmentItem
    course: CourseDetail
    completed_lesson_ids: list[UUID]


class LessonProgressResponse(BaseModel):
    """Updated progress state after marking a lesson complete or incomplete."""

    course_id: UUID
    lesson_id: UUID
    is_completed: bool
    progress_percent: int
    completed_at: datetime | None
    completed_lesson_ids: list[UUID]
