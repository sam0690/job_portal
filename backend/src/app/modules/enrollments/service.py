from datetime import UTC, datetime
from typing import cast
from uuid import UUID

from arq.connections import ArqRedis
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.database import uuid7
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationAppError,
)
from app.core.storage import StorageService
from app.modules.audit.service import record_audit_event
from app.modules.courses.models import Course, CourseLesson, CourseModule, CourseResource
from app.modules.courses.service import resolve_course_thumbnail_url, to_course_detail
from app.modules.enrollments.models import Enrollment, LessonProgress
from app.modules.enrollments.schemas import (
    EnrollmentItem,
    EnrollmentStatus,
    LearningCourseResponse,
    LessonProgressResponse,
)
from app.modules.notifications.service import enqueue_email
from app.modules.notifications.templates import build_course_enrollment_email
from app.modules.users.models import User


def calculate_progress_percent(completed_lessons: int, total_lessons: int) -> int:
    """Compute bounded integer completion percentage (0..100)."""
    if total_lessons <= 0 or completed_lessons <= 0:
        return 0
    if completed_lessons >= total_lessons:
        return 100
    return round((completed_lessons / total_lessons) * 100)


def _to_enrollment_item(enrollment: Enrollment, storage: StorageService) -> EnrollmentItem:
    course = enrollment.course
    lessons_count = sum(len(mod.lessons) for mod in course.modules)
    return EnrollmentItem(
        id=enrollment.id,
        course_id=course.id,
        course_slug=course.slug,
        course_title=course.title,
        instructor_name=course.instructor_name,
        thumbnail_url=resolve_course_thumbnail_url(course, storage),
        lessons_count=lessons_count,
        status=cast(EnrollmentStatus, enrollment.status),
        progress_percent=enrollment.progress_percent,
        enrolled_at=enrollment.enrolled_at,
        completed_at=enrollment.completed_at,
    )


async def enroll_in_free_course(
    db: AsyncSession,
    *,
    course_id: UUID,
    user: User,
    storage: StorageService,
    settings: Settings,
    arq_pool: ArqRedis,
    ip_address: str | None = None,
) -> EnrollmentItem:
    """Enroll an authenticated user into a published free course."""
    course_stmt = (
        select(Course)
        .options(
            selectinload(Course.thumbnail_file),
            selectinload(Course.modules).selectinload(CourseModule.lessons),
        )
        .where(
            Course.id == course_id,
            Course.is_published.is_(True),
            Course.deleted_at.is_(None),
        )
    )
    course = (await db.execute(course_stmt)).scalar_one_or_none()
    if course is None:
        raise NotFoundError("Course not found", code="COURSE_NOT_FOUND")

    if not course.is_free:
        raise ValidationAppError(
            "Paid courses require checkout before enrollment",
            code="PAID_COURSE_REQUIRES_CHECKOUT",
        )

    existing = (
        await db.execute(
            select(Enrollment).where(
                Enrollment.user_id == user.id,
                Enrollment.course_id == course.id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        if existing.status == "REVOKED":
            raise ForbiddenError(
                "Your enrollment in this course has been revoked",
                code="ENROLLMENT_REVOKED",
            )
        raise ConflictError(
            "You are already enrolled in this course",
            code="ALREADY_ENROLLED",
        )

    enrollment = Enrollment(
        id=uuid7(),
        user_id=user.id,
        course_id=course.id,
        status="ACTIVE",
        progress_percent=0,
        enrolled_at=datetime.now(UTC),
    )
    db.add(enrollment)
    await db.flush()

    await record_audit_event(
        db,
        actor_id=user.id,
        action="course.enrolled",
        resource_type="enrollment",
        resource_id=str(enrollment.id),
        metadata={"course_id": str(course.id), "course_slug": course.slug},
        ip_address=ip_address,
    )
    await db.commit()

    reloaded = (
        await db.execute(
            select(Enrollment)
            .options(
                selectinload(Enrollment.course).selectinload(Course.thumbnail_file),
                selectinload(Enrollment.course)
                .selectinload(Course.modules)
                .selectinload(CourseModule.lessons),
            )
            .where(Enrollment.id == enrollment.id)
        )
    ).scalar_one()

    course_url = f"{settings.FRONTEND_URL.rstrip('/')}/dashboard/courses/{course.slug}/learn"
    rendered = build_course_enrollment_email(
        full_name=user.full_name,
        course_title=course.title,
        course_url=course_url,
    )
    await enqueue_email(
        arq_pool,
        to_email=user.email,
        subject=rendered.subject,
        html_body=rendered.html_body,
        text_body=rendered.text_body,
    )

    return _to_enrollment_item(reloaded, storage)


async def list_my_enrollments(
    db: AsyncSession,
    *,
    user_id: UUID,
    storage: StorageService,
) -> list[EnrollmentItem]:
    """Return all course enrollments for the authenticated student."""
    stmt = (
        select(Enrollment)
        .join(Course, Enrollment.course_id == Course.id)
        .options(
            selectinload(Enrollment.course).selectinload(Course.thumbnail_file),
            selectinload(Enrollment.course)
            .selectinload(Course.modules)
            .selectinload(CourseModule.lessons),
        )
        .where(
            Enrollment.user_id == user_id,
            Course.deleted_at.is_(None),
        )
        .order_by(Enrollment.enrolled_at.desc())
    )
    enrollments = list((await db.execute(stmt)).scalars().all())
    return [_to_enrollment_item(item, storage) for item in enrollments]


async def get_learning_course(
    db: AsyncSession,
    *,
    user_id: UUID,
    course_slug: str,
    storage: StorageService,
) -> LearningCourseResponse:
    """Return full curriculum and completed lesson IDs for an actively enrolled student."""
    stmt = (
        select(Enrollment)
        .join(Course, Enrollment.course_id == Course.id)
        .options(
            selectinload(Enrollment.course).selectinload(Course.thumbnail_file),
            selectinload(Enrollment.course)
            .selectinload(Course.modules)
            .selectinload(CourseModule.lessons)
            .selectinload(CourseLesson.resources)
            .selectinload(CourseResource.file),
            selectinload(Enrollment.lesson_progress_items),
        )
        .where(
            Enrollment.user_id == user_id,
            Course.slug == course_slug,
            Course.is_published.is_(True),
            Course.deleted_at.is_(None),
        )
    )
    enrollment = (await db.execute(stmt)).scalar_one_or_none()
    if enrollment is None or enrollment.status != "ACTIVE":
        raise ForbiddenError(
            "Active enrollment is required to access this course",
            code="ENROLLMENT_REQUIRED",
        )

    completed_ids = [
        item.lesson_id for item in enrollment.lesson_progress_items if item.is_completed
    ]
    return LearningCourseResponse(
        enrollment=_to_enrollment_item(enrollment, storage),
        course=to_course_detail(enrollment.course, storage),
        completed_lesson_ids=completed_ids,
    )


async def _recompute_enrollment_progress(
    db: AsyncSession,
    *,
    enrollment: Enrollment,
) -> tuple[int, list[UUID]]:
    total_lessons = int(
        (
            await db.execute(
                select(func.count(CourseLesson.id))
                .join(CourseModule, CourseLesson.module_id == CourseModule.id)
                .where(CourseModule.course_id == enrollment.course_id)
            )
        ).scalar_one()
    )
    completed_ids = list(
        (
            await db.execute(
                select(LessonProgress.lesson_id)
                .join(CourseLesson, LessonProgress.lesson_id == CourseLesson.id)
                .join(CourseModule, CourseLesson.module_id == CourseModule.id)
                .where(
                    LessonProgress.enrollment_id == enrollment.id,
                    LessonProgress.is_completed.is_(True),
                    CourseModule.course_id == enrollment.course_id,
                )
            )
        )
        .scalars()
        .all()
    )
    progress = calculate_progress_percent(len(completed_ids), total_lessons)
    enrollment.progress_percent = progress
    if total_lessons > 0 and progress == 100:
        enrollment.completed_at = enrollment.completed_at or datetime.now(UTC)
    else:
        enrollment.completed_at = None
    return progress, completed_ids


async def set_lesson_completion(
    db: AsyncSession,
    *,
    user_id: UUID,
    course_id: UUID,
    lesson_id: UUID,
    completed: bool,
) -> LessonProgressResponse:
    """Atomically mark or unmark a lesson as completed and update enrollment progress."""
    enrollment = (
        await db.execute(
            select(Enrollment)
            .where(
                Enrollment.user_id == user_id,
                Enrollment.course_id == course_id,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if enrollment is None or enrollment.status != "ACTIVE":
        raise ForbiddenError(
            "Active enrollment is required to update lesson progress",
            code="ENROLLMENT_REQUIRED",
        )

    lesson = (
        await db.execute(
            select(CourseLesson)
            .join(CourseModule, CourseLesson.module_id == CourseModule.id)
            .where(
                CourseLesson.id == lesson_id,
                CourseModule.course_id == course_id,
            )
        )
    ).scalar_one_or_none()
    if lesson is None:
        raise NotFoundError("Lesson not found in this course", code="LESSON_NOT_FOUND")

    if completed:
        existing = (
            await db.execute(
                select(LessonProgress).where(
                    LessonProgress.enrollment_id == enrollment.id,
                    LessonProgress.lesson_id == lesson_id,
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            db.add(
                LessonProgress(
                    id=uuid7(),
                    enrollment_id=enrollment.id,
                    lesson_id=lesson_id,
                    is_completed=True,
                    completed_at=datetime.now(UTC),
                )
            )
        else:
            existing.is_completed = True
            existing.completed_at = datetime.now(UTC)
    else:
        await db.execute(
            delete(LessonProgress).where(
                LessonProgress.enrollment_id == enrollment.id,
                LessonProgress.lesson_id == lesson_id,
            )
        )

    await db.flush()
    progress, completed_ids = await _recompute_enrollment_progress(db, enrollment=enrollment)
    await db.commit()

    return LessonProgressResponse(
        course_id=course_id,
        lesson_id=lesson_id,
        is_completed=completed,
        progress_percent=progress,
        completed_at=enrollment.completed_at,
        completed_lesson_ids=completed_ids,
    )
