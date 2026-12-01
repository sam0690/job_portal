import re
from datetime import UTC, datetime
from decimal import Decimal
from typing import cast
from uuid import UUID

from sqlalchemy import ColumnElement, func, select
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
from app.core.pagination import Page, PaginationParams
from app.core.sanitizer import sanitize_html
from app.core.storage import StorageService, is_valid_image_magic_bytes, sanitize_filename
from app.modules.audit.service import record_audit_event
from app.modules.courses.models import (
    Course,
    CourseLesson,
    CourseModule,
    CourseResource,
)
from app.modules.courses.schemas import (
    AdminCourseDetail,
    AdminLessonDetail,
    AdminModuleDetail,
    CourseCreateRequest,
    CourseDetail,
    CourseLessonContentResponse,
    CourseLessonCreateRequest,
    CourseLessonSummary,
    CourseLessonUpdateRequest,
    CourseModuleCreateRequest,
    CourseModuleSummary,
    CourseModuleUpdateRequest,
    CourseResourceConfirmRequest,
    CourseResourceDownloadResponse,
    CourseResourceSummary,
    CourseResourceUploadIntentRequest,
    CourseSummary,
    CourseThumbnailUploadIntentRequest,
    CourseUpdateRequest,
    CourseUploadIntentResponse,
    LessonContentType,
)
from app.modules.documents.models import FileRecord

_SLUG_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")

_ALLOWED_THUMBNAIL_TYPES: dict[str, str] = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
}


def _slugify(value: str, *, fallback: str = "course") -> str:
    slug = _SLUG_NON_ALNUM_RE.sub("-", value.lower().strip()).strip("-")
    return slug[:180] if slug else fallback


async def _ensure_unique_course_slug(db: AsyncSession, raw_value: str) -> str:
    base = _slugify(raw_value)
    existing = (await db.execute(select(Course.id).where(Course.slug == base))).scalar_one_or_none()
    if existing is None:
        return base
    return f"{base}-{str(uuid7())[:8]}"


def resolve_course_thumbnail_url(course: Course, storage: StorageService) -> str | None:
    """Resolve public URL for a verified course thumbnail if present."""
    if course.thumbnail_file is None or course.thumbnail_file.upload_status != "VERIFIED":
        return None
    return storage.get_public_object_url(course.thumbnail_file.storage_key)


def _count_lessons(course: Course) -> int:
    return sum(len(mod.lessons) for mod in course.modules)


def _to_resource_summary(resource: CourseResource) -> CourseResourceSummary:
    return CourseResourceSummary(
        id=resource.id,
        title=resource.title,
        original_filename=resource.file.original_filename,
        size_bytes=resource.file.size_bytes,
        sort_order=resource.sort_order,
    )


def to_course_summary(course: Course, storage: StorageService) -> CourseSummary:
    """Serialize Course ORM entity to CourseSummary."""
    return CourseSummary(
        id=course.id,
        slug=course.slug,
        title=course.title,
        subtitle=course.subtitle,
        category=course.category,
        level=course.level,
        instructor_name=course.instructor_name,
        price_npr=course.price_npr,
        currency=course.currency,
        is_free=course.is_free,
        thumbnail_url=resolve_course_thumbnail_url(course, storage),
        lessons_count=_count_lessons(course),
        is_published=course.is_published,
        published_at=course.published_at,
    )


def to_course_detail(course: Course, storage: StorageService) -> CourseDetail:
    """Serialize Course ORM entity to public CourseDetail (omitting gated lesson bodies)."""
    modules = [
        CourseModuleSummary(
            id=mod.id,
            title=mod.title,
            description=mod.description,
            sort_order=mod.sort_order,
            lessons=[
                CourseLessonSummary(
                    id=lesson.id,
                    title=lesson.title,
                    content_type=cast(LessonContentType, lesson.content_type),
                    duration_minutes=lesson.duration_minutes,
                    is_preview=lesson.is_preview,
                    sort_order=lesson.sort_order,
                    resources_count=len(lesson.resources),
                )
                for lesson in mod.lessons
            ],
        )
        for mod in course.modules
    ]
    return CourseDetail(
        id=course.id,
        slug=course.slug,
        title=course.title,
        subtitle=course.subtitle,
        category=course.category,
        level=course.level,
        instructor_name=course.instructor_name,
        instructor_bio=course.instructor_bio,
        description_html=course.description_html,
        price_npr=course.price_npr,
        currency=course.currency,
        is_free=course.is_free,
        thumbnail_url=resolve_course_thumbnail_url(course, storage),
        lessons_count=_count_lessons(course),
        is_published=course.is_published,
        published_at=course.published_at,
        modules=modules,
    )


def to_admin_course_detail(course: Course, storage: StorageService) -> AdminCourseDetail:
    """Serialize Course ORM entity to full AdminCourseDetail."""
    modules = [
        AdminModuleDetail(
            id=mod.id,
            course_id=mod.course_id,
            title=mod.title,
            description=mod.description,
            sort_order=mod.sort_order,
            created_at=mod.created_at,
            updated_at=mod.updated_at,
            lessons=[
                AdminLessonDetail(
                    id=lesson.id,
                    module_id=lesson.module_id,
                    title=lesson.title,
                    content_type=cast(LessonContentType, lesson.content_type),
                    content_html=lesson.content_html,
                    media_url=lesson.media_url,
                    media_provider=lesson.media_provider,
                    duration_minutes=lesson.duration_minutes,
                    is_preview=lesson.is_preview,
                    sort_order=lesson.sort_order,
                    resources=[_to_resource_summary(r) for r in lesson.resources],
                    created_at=lesson.created_at,
                    updated_at=lesson.updated_at,
                )
                for lesson in mod.lessons
            ],
        )
        for mod in course.modules
    ]
    return AdminCourseDetail(
        id=course.id,
        slug=course.slug,
        title=course.title,
        subtitle=course.subtitle,
        category=course.category,
        level=course.level,
        instructor_name=course.instructor_name,
        instructor_bio=course.instructor_bio,
        description_html=course.description_html,
        price_npr=course.price_npr,
        currency=course.currency,
        is_free=course.is_free,
        thumbnail_file_id=course.thumbnail_file_id,
        thumbnail_url=resolve_course_thumbnail_url(course, storage),
        lessons_count=_count_lessons(course),
        is_published=course.is_published,
        published_at=course.published_at,
        modules=modules,
        created_at=course.created_at,
        updated_at=course.updated_at,
    )


def _course_load_options() -> tuple[object, ...]:
    return (
        selectinload(Course.thumbnail_file),
        selectinload(Course.modules)
        .selectinload(CourseModule.lessons)
        .selectinload(CourseLesson.resources)
        .selectinload(CourseResource.file),
    )


async def get_course_by_id_with_curriculum(
    db: AsyncSession,
    course_id: UUID,
    *,
    published_only: bool = False,
) -> Course:
    """Load an active course with its full module/lesson/resource tree."""
    filters: list[ColumnElement[bool]] = [
        Course.id == course_id,
        Course.deleted_at.is_(None),
    ]
    if published_only:
        filters.append(Course.is_published.is_(True))

    stmt = (
        select(Course)
        .options(*_course_load_options())  # type: ignore[arg-type]
        .where(*filters)
        .execution_options(populate_existing=True)
    )
    course = (await db.execute(stmt)).scalar_one_or_none()
    if course is None:
        raise NotFoundError("Course not found", code="COURSE_NOT_FOUND")
    return course


async def get_public_course_by_slug(
    db: AsyncSession,
    slug: str,
    storage: StorageService,
) -> CourseDetail:
    """Fetch a single published course by slug."""
    stmt = (
        select(Course)
        .options(*_course_load_options())  # type: ignore[arg-type]
        .where(
            Course.slug == slug,
            Course.is_published.is_(True),
            Course.deleted_at.is_(None),
        )
    )
    course = (await db.execute(stmt)).scalar_one_or_none()
    if course is None:
        raise NotFoundError("Course not found", code="COURSE_NOT_FOUND")
    return to_course_detail(course, storage)


async def list_public_courses(
    db: AsyncSession,
    *,
    params: PaginationParams,
    storage: StorageService,
    q: str | None = None,
    is_free: bool | None = None,
    category: str | None = None,
    level: str | None = None,
) -> Page[CourseSummary]:
    """List published courses with search and tier/category/level filters."""
    filters: list[ColumnElement[bool]] = [
        Course.is_published.is_(True),
        Course.deleted_at.is_(None),
    ]
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(
            Course.title.ilike(pattern)
            | Course.subtitle.ilike(pattern)
            | Course.instructor_name.ilike(pattern)
        )
    if is_free is not None:
        filters.append(Course.is_free.is_(is_free))
    if category and category.strip():
        filters.append(Course.category.ilike(category.strip()))
    if level and level.strip():
        filters.append(Course.level == level.strip().upper())

    total_items = int(
        (await db.execute(select(func.count(Course.id)).where(*filters))).scalar_one()
    )
    stmt = (
        select(Course)
        .options(*_course_load_options())  # type: ignore[arg-type]
        .where(*filters)
        .order_by(Course.published_at.desc().nullslast(), Course.created_at.desc())
        .offset(params.offset)
        .limit(params.page_size)
    )
    courses = list((await db.execute(stmt)).scalars().all())
    return Page.build(
        items=[to_course_summary(c, storage) for c in courses],
        total_items=total_items,
        params=params,
    )


async def _has_active_enrollment(
    db: AsyncSession,
    *,
    user_id: UUID,
    course_id: UUID,
) -> bool:
    from app.modules.enrollments.models import Enrollment

    stmt = select(Enrollment.id).where(
        Enrollment.user_id == user_id,
        Enrollment.course_id == course_id,
        Enrollment.status == "ACTIVE",
    )
    return (await db.execute(stmt)).scalar_one_or_none() is not None


async def get_lesson_content_for_viewer(
    db: AsyncSession,
    *,
    slug: str,
    lesson_id: UUID,
    viewer_user_id: UUID | None,
) -> CourseLessonContentResponse:
    """Return full lesson content if lesson is preview or viewer is actively enrolled."""
    stmt = (
        select(CourseLesson)
        .join(CourseModule, CourseLesson.module_id == CourseModule.id)
        .join(Course, CourseModule.course_id == Course.id)
        .options(
            selectinload(CourseLesson.module).selectinload(CourseModule.course),
            selectinload(CourseLesson.resources).selectinload(CourseResource.file),
        )
        .where(
            CourseLesson.id == lesson_id,
            Course.slug == slug,
            Course.is_published.is_(True),
            Course.deleted_at.is_(None),
        )
    )
    lesson = (await db.execute(stmt)).scalar_one_or_none()
    if lesson is None:
        raise NotFoundError("Lesson not found", code="LESSON_NOT_FOUND")

    course = lesson.module.course
    if not lesson.is_preview and (
        viewer_user_id is None
        or not await _has_active_enrollment(db, user_id=viewer_user_id, course_id=course.id)
    ):
        raise ForbiddenError(
            "Enroll in this course to access this lesson",
            code="ENROLLMENT_REQUIRED",
        )

    return CourseLessonContentResponse(
        id=lesson.id,
        module_id=lesson.module_id,
        course_id=course.id,
        course_slug=course.slug,
        title=lesson.title,
        content_type=cast(LessonContentType, lesson.content_type),
        content_html=lesson.content_html,
        media_url=lesson.media_url,
        media_provider=lesson.media_provider,
        duration_minutes=lesson.duration_minutes,
        is_preview=lesson.is_preview,
        resources=[_to_resource_summary(r) for r in lesson.resources],
    )


async def get_course_resource_download_url(
    db: AsyncSession,
    *,
    course_id: UUID,
    resource_id: UUID,
    user_id: UUID,
    storage: StorageService,
    settings: Settings,
) -> CourseResourceDownloadResponse:
    """Issue a short-lived presigned GET URL for a private course PDF if actively enrolled."""
    stmt = (
        select(CourseResource)
        .join(CourseLesson, CourseResource.lesson_id == CourseLesson.id)
        .join(CourseModule, CourseLesson.module_id == CourseModule.id)
        .join(Course, CourseModule.course_id == Course.id)
        .options(selectinload(CourseResource.file))
        .where(
            CourseResource.id == resource_id,
            Course.id == course_id,
            Course.is_published.is_(True),
            Course.deleted_at.is_(None),
        )
    )
    resource = (await db.execute(stmt)).scalar_one_or_none()
    if resource is None:
        raise NotFoundError("Course resource not found", code="RESOURCE_NOT_FOUND")

    if not await _has_active_enrollment(db, user_id=user_id, course_id=course_id):
        raise ForbiddenError(
            "Active course enrollment is required to download this resource",
            code="ENROLLMENT_REQUIRED",
        )

    if resource.file.upload_status != "VERIFIED" or resource.file.deleted_at is not None:
        raise NotFoundError("Resource file is unavailable", code="RESOURCE_FILE_UNAVAILABLE")

    download_url = await storage.create_presigned_get_url(
        bucket_type="PRIVATE",
        storage_key=resource.file.storage_key,
        filename=resource.file.original_filename,
        content_type=resource.file.content_type,
        expires_in=settings.B2_PRESIGNED_GET_EXPIRE_SECONDS,
    )
    return CourseResourceDownloadResponse(
        download_url=download_url,
        expires_in=settings.B2_PRESIGNED_GET_EXPIRE_SECONDS,
        filename=resource.file.original_filename,
    )


async def list_admin_courses(
    db: AsyncSession,
    *,
    params: PaginationParams,
    storage: StorageService,
    q: str | None = None,
) -> Page[CourseSummary]:
    """List all non-deleted courses for the admin console."""
    filters: list[ColumnElement[bool]] = [Course.deleted_at.is_(None)]
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(
            Course.title.ilike(pattern)
            | Course.instructor_name.ilike(pattern)
            | Course.category.ilike(pattern)
        )

    total_items = int(
        (await db.execute(select(func.count(Course.id)).where(*filters))).scalar_one()
    )
    stmt = (
        select(Course)
        .options(*_course_load_options())  # type: ignore[arg-type]
        .where(*filters)
        .order_by(Course.created_at.desc())
        .offset(params.offset)
        .limit(params.page_size)
    )
    courses = list((await db.execute(stmt)).scalars().all())
    return Page.build(
        items=[to_course_summary(c, storage) for c in courses],
        total_items=total_items,
        params=params,
    )


async def create_admin_course(
    db: AsyncSession,
    *,
    payload: CourseCreateRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Create a new draft course and record an audit event."""
    slug = await _ensure_unique_course_slug(db, payload.slug or payload.title)
    sanitized_desc = sanitize_html(payload.description_html) or ""

    course = Course(
        id=uuid7(),
        slug=slug,
        title=payload.title.strip(),
        subtitle=payload.subtitle.strip() if payload.subtitle else None,
        category=payload.category.strip() if payload.category else None,
        level=payload.level,
        instructor_name=payload.instructor_name.strip(),
        instructor_bio=payload.instructor_bio.strip() if payload.instructor_bio else None,
        description_html=sanitized_desc,
        is_free=payload.is_free,
        price_npr=Decimal("0.00") if payload.is_free else payload.price_npr,
        currency="NPR",
        is_published=False,
        created_by=actor_id,
    )
    db.add(course)
    await db.flush()

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.created",
        resource_type="course",
        resource_id=str(course.id),
        metadata={"title": course.title, "slug": course.slug, "is_free": course.is_free},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course.id)
    return to_admin_course_detail(reloaded, storage)


async def update_admin_course(
    db: AsyncSession,
    *,
    course_id: UUID,
    payload: CourseUpdateRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Update course metadata, pricing consistency, or publish state."""
    course = await get_course_by_id_with_curriculum(db, course_id)

    if payload.title is not None:
        course.title = payload.title.strip()
    if payload.subtitle is not None:
        course.subtitle = payload.subtitle.strip() or None
    if payload.category is not None:
        course.category = payload.category.strip() or None
    if payload.level is not None:
        course.level = payload.level
    if payload.instructor_name is not None:
        course.instructor_name = payload.instructor_name.strip()
    if payload.instructor_bio is not None:
        course.instructor_bio = payload.instructor_bio.strip() or None
    if payload.description_html is not None:
        course.description_html = sanitize_html(payload.description_html) or ""

    new_is_free = payload.is_free if payload.is_free is not None else course.is_free
    new_price = payload.price_npr if payload.price_npr is not None else course.price_npr
    if new_is_free:
        new_price = Decimal("0.00")
    elif new_price <= Decimal("0.00"):
        raise ValidationAppError(
            "Paid courses must have price_npr greater than 0.00",
            code="INVALID_COURSE_PRICE",
        )
    course.is_free = new_is_free
    course.price_npr = new_price

    action = "course.updated"
    if payload.is_published is not None and payload.is_published != course.is_published:
        course.is_published = payload.is_published
        if payload.is_published:
            course.published_at = course.published_at or datetime.now(UTC)
            action = "course.published"
        else:
            action = "course.unpublished"

    await record_audit_event(
        db,
        actor_id=actor_id,
        action=action,
        resource_type="course",
        resource_id=str(course.id),
        metadata={"is_published": course.is_published, "is_free": course.is_free},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course.id)
    return to_admin_course_detail(reloaded, storage)


async def delete_admin_course(
    db: AsyncSession,
    *,
    course_id: UUID,
    actor_id: UUID,
    ip_address: str | None = None,
) -> None:
    """Soft-delete a course and unpublish it."""
    course = await get_course_by_id_with_curriculum(db, course_id)
    course.deleted_at = datetime.now(UTC)
    course.is_published = False

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.deleted",
        resource_type="course",
        resource_id=str(course.id),
        metadata={"slug": course.slug},
        ip_address=ip_address,
    )
    await db.commit()


async def create_thumbnail_upload_intent(
    db: AsyncSession,
    *,
    course_id: UUID,
    actor_id: UUID,
    payload: CourseThumbnailUploadIntentRequest,
    storage: StorageService,
    settings: Settings,
) -> CourseUploadIntentResponse:
    """Create a PENDING FileRecord in portal-public and return a presigned PUT URL."""
    course = await get_course_by_id_with_curriculum(db, course_id)
    ext = _ALLOWED_THUMBNAIL_TYPES.get(payload.content_type)
    if ext is None:
        raise ValidationAppError(
            "Course thumbnail must be a PNG, JPEG, or WebP image",
            code="INVALID_THUMBNAIL_CONTENT_TYPE",
        )
    if payload.size_bytes > settings.COURSE_THUMBNAIL_MAX_SIZE_BYTES:
        max_bytes = settings.COURSE_THUMBNAIL_MAX_SIZE_BYTES
        raise ValidationAppError(
            f"Course thumbnail exceeds maximum size of {max_bytes} bytes",
            code="THUMBNAIL_TOO_LARGE",
        )

    file_id = uuid7()
    storage_key = f"courses/{course.id}/thumb-{file_id}.{ext}"
    safe_name = sanitize_filename(payload.filename, fallback=f"thumbnail.{ext}")

    file_record = FileRecord(
        id=file_id,
        uploaded_by=actor_id,
        bucket_type="PUBLIC",
        storage_key=storage_key,
        original_filename=safe_name,
        content_type=payload.content_type,
        size_bytes=payload.size_bytes,
        upload_status="PENDING",
    )
    db.add(file_record)
    await db.flush()

    upload_url = await storage.create_presigned_put_url(
        bucket_type="PUBLIC",
        storage_key=storage_key,
        content_type=payload.content_type,
        content_length=payload.size_bytes,
    )
    await db.commit()

    return CourseUploadIntentResponse(
        file_id=file_id,
        upload_url=upload_url,
        storage_key=storage_key,
        expires_in_seconds=settings.B2_PRESIGNED_PUT_EXPIRE_SECONDS,
    )


async def confirm_thumbnail_upload(
    db: AsyncSession,
    *,
    course_id: UUID,
    file_id: UUID,
    actor_id: UUID,
    storage: StorageService,
    settings: Settings,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Verify uploaded thumbnail magic bytes in B2 and attach it to the course."""
    course = await get_course_by_id_with_curriculum(db, course_id)
    stmt = select(FileRecord).where(
        FileRecord.id == file_id,
        FileRecord.deleted_at.is_(None),
    )
    file_record = (await db.execute(stmt)).scalar_one_or_none()
    expected_prefix = f"courses/{course.id}/thumb-"
    if file_record is None or not file_record.storage_key.startswith(expected_prefix):
        raise NotFoundError("Thumbnail upload record not found", code="THUMBNAIL_FILE_NOT_FOUND")
    if file_record.upload_status != "PENDING":
        raise ConflictError(
            "Thumbnail upload has already been processed",
            code="THUMBNAIL_ALREADY_PROCESSED",
        )

    head = await storage.head_object(
        bucket_type="PUBLIC",
        storage_key=file_record.storage_key,
    )
    if head.content_length <= 0 or head.content_length > settings.COURSE_THUMBNAIL_MAX_SIZE_BYTES:
        file_record.upload_status = "FAILED"
        await db.commit()
        raise ValidationAppError(
            "Uploaded thumbnail size is invalid", code="INVALID_THUMBNAIL_SIZE"
        )

    header_bytes = await storage.get_object_bytes(
        bucket_type="PUBLIC",
        storage_key=file_record.storage_key,
        byte_range="bytes=0-11",
    )
    if not is_valid_image_magic_bytes(header_bytes, file_record.content_type):
        file_record.upload_status = "FAILED"
        await db.commit()
        raise ValidationAppError(
            "Uploaded file does not match declared image format",
            code="INVALID_IMAGE_MAGIC_BYTES",
        )

    file_record.size_bytes = head.content_length
    file_record.upload_status = "VERIFIED"
    file_record.verified_at = datetime.now(UTC)
    course.thumbnail_file_id = file_record.id

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.thumbnail_updated",
        resource_type="course",
        resource_id=str(course.id),
        metadata={"file_id": str(file_record.id)},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course.id)
    return to_admin_course_detail(reloaded, storage)


async def create_module(
    db: AsyncSession,
    *,
    course_id: UUID,
    payload: CourseModuleCreateRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Create a module inside a course."""
    course = await get_course_by_id_with_curriculum(db, course_id)
    module = CourseModule(
        id=uuid7(),
        course_id=course.id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        sort_order=payload.sort_order,
    )
    db.add(module)
    await db.flush()

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.module_created",
        resource_type="course_module",
        resource_id=str(module.id),
        metadata={"course_id": str(course.id), "title": module.title},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course.id)
    return to_admin_course_detail(reloaded, storage)


async def update_module(
    db: AsyncSession,
    *,
    course_id: UUID,
    module_id: UUID,
    payload: CourseModuleUpdateRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Update a course module."""
    await get_course_by_id_with_curriculum(db, course_id)
    stmt = select(CourseModule).where(
        CourseModule.id == module_id,
        CourseModule.course_id == course_id,
    )
    module = (await db.execute(stmt)).scalar_one_or_none()
    if module is None:
        raise NotFoundError("Course module not found", code="MODULE_NOT_FOUND")

    if payload.title is not None:
        module.title = payload.title.strip()
    if payload.description is not None:
        module.description = payload.description.strip() or None
    if payload.sort_order is not None:
        module.sort_order = payload.sort_order

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.module_updated",
        resource_type="course_module",
        resource_id=str(module.id),
        metadata={"course_id": str(course_id)},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course_id)
    return to_admin_course_detail(reloaded, storage)


async def delete_module(
    db: AsyncSession,
    *,
    course_id: UUID,
    module_id: UUID,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Delete a course module and its lessons."""
    await get_course_by_id_with_curriculum(db, course_id)
    stmt = select(CourseModule).where(
        CourseModule.id == module_id,
        CourseModule.course_id == course_id,
    )
    module = (await db.execute(stmt)).scalar_one_or_none()
    if module is None:
        raise NotFoundError("Course module not found", code="MODULE_NOT_FOUND")

    await db.delete(module)
    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.module_deleted",
        resource_type="course_module",
        resource_id=str(module_id),
        metadata={"course_id": str(course_id)},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course_id)
    return to_admin_course_detail(reloaded, storage)


async def create_lesson(
    db: AsyncSession,
    *,
    course_id: UUID,
    module_id: UUID,
    payload: CourseLessonCreateRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Create a lesson inside a course module."""
    await get_course_by_id_with_curriculum(db, course_id)
    module = (
        await db.execute(
            select(CourseModule).where(
                CourseModule.id == module_id,
                CourseModule.course_id == course_id,
            )
        )
    ).scalar_one_or_none()
    if module is None:
        raise NotFoundError("Course module not found", code="MODULE_NOT_FOUND")

    lesson = CourseLesson(
        id=uuid7(),
        module_id=module.id,
        title=payload.title.strip(),
        content_type=payload.content_type,
        content_html=sanitize_html(payload.content_html) or "",
        media_url=payload.media_url.strip() if payload.media_url else None,
        media_provider=payload.media_provider.strip() if payload.media_provider else None,
        duration_minutes=payload.duration_minutes,
        is_preview=payload.is_preview,
        sort_order=payload.sort_order,
    )
    db.add(lesson)
    await db.flush()

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.lesson_created",
        resource_type="course_lesson",
        resource_id=str(lesson.id),
        metadata={"course_id": str(course_id), "module_id": str(module.id)},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course_id)
    return to_admin_course_detail(reloaded, storage)


async def update_lesson(
    db: AsyncSession,
    *,
    course_id: UUID,
    lesson_id: UUID,
    payload: CourseLessonUpdateRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Update a course lesson."""
    await get_course_by_id_with_curriculum(db, course_id)
    stmt = (
        select(CourseLesson)
        .join(CourseModule, CourseLesson.module_id == CourseModule.id)
        .where(
            CourseLesson.id == lesson_id,
            CourseModule.course_id == course_id,
        )
    )
    lesson = (await db.execute(stmt)).scalar_one_or_none()
    if lesson is None:
        raise NotFoundError("Course lesson not found", code="LESSON_NOT_FOUND")

    if payload.title is not None:
        lesson.title = payload.title.strip()
    if payload.content_type is not None:
        lesson.content_type = payload.content_type
    if payload.content_html is not None:
        lesson.content_html = sanitize_html(payload.content_html) or ""
    if payload.media_url is not None:
        lesson.media_url = payload.media_url.strip() or None
    if payload.media_provider is not None:
        lesson.media_provider = payload.media_provider.strip() or None
    if payload.duration_minutes is not None:
        lesson.duration_minutes = payload.duration_minutes
    if payload.is_preview is not None:
        lesson.is_preview = payload.is_preview
    if payload.sort_order is not None:
        lesson.sort_order = payload.sort_order

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.lesson_updated",
        resource_type="course_lesson",
        resource_id=str(lesson.id),
        metadata={"course_id": str(course_id)},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course_id)
    return to_admin_course_detail(reloaded, storage)


async def delete_lesson(
    db: AsyncSession,
    *,
    course_id: UUID,
    lesson_id: UUID,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Delete a lesson from a course module."""
    await get_course_by_id_with_curriculum(db, course_id)
    stmt = (
        select(CourseLesson)
        .join(CourseModule, CourseLesson.module_id == CourseModule.id)
        .where(
            CourseLesson.id == lesson_id,
            CourseModule.course_id == course_id,
        )
    )
    lesson = (await db.execute(stmt)).scalar_one_or_none()
    if lesson is None:
        raise NotFoundError("Course lesson not found", code="LESSON_NOT_FOUND")

    await db.delete(lesson)
    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.lesson_deleted",
        resource_type="course_lesson",
        resource_id=str(lesson_id),
        metadata={"course_id": str(course_id)},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course_id)
    return to_admin_course_detail(reloaded, storage)


async def create_resource_upload_intent(
    db: AsyncSession,
    *,
    course_id: UUID,
    lesson_id: UUID,
    actor_id: UUID,
    payload: CourseResourceUploadIntentRequest,
    storage: StorageService,
    settings: Settings,
) -> CourseUploadIntentResponse:
    """Create a PENDING FileRecord in portal-private for a course PDF resource."""
    await get_course_by_id_with_curriculum(db, course_id)
    lesson = (
        await db.execute(
            select(CourseLesson)
            .join(CourseModule, CourseLesson.module_id == CourseModule.id)
            .where(CourseLesson.id == lesson_id, CourseModule.course_id == course_id)
        )
    ).scalar_one_or_none()
    if lesson is None:
        raise NotFoundError("Course lesson not found", code="LESSON_NOT_FOUND")

    if payload.size_bytes > settings.COURSE_RESOURCE_MAX_SIZE_BYTES:
        max_bytes = settings.COURSE_RESOURCE_MAX_SIZE_BYTES
        raise ValidationAppError(
            f"Course resource exceeds maximum size of {max_bytes} bytes",
            code="RESOURCE_TOO_LARGE",
        )

    file_id = uuid7()
    storage_key = f"courses/{course_id}/resources/{file_id}.pdf"
    safe_name = sanitize_filename(payload.filename, fallback="resource.pdf")

    file_record = FileRecord(
        id=file_id,
        uploaded_by=actor_id,
        bucket_type="PRIVATE",
        storage_key=storage_key,
        original_filename=safe_name,
        content_type="application/pdf",
        size_bytes=payload.size_bytes,
        upload_status="PENDING",
    )
    db.add(file_record)
    await db.flush()

    upload_url = await storage.create_presigned_put_url(
        bucket_type="PRIVATE",
        storage_key=storage_key,
        content_type="application/pdf",
        content_length=payload.size_bytes,
    )
    await db.commit()

    return CourseUploadIntentResponse(
        file_id=file_id,
        upload_url=upload_url,
        storage_key=storage_key,
        expires_in_seconds=settings.B2_PRESIGNED_PUT_EXPIRE_SECONDS,
    )


async def confirm_resource_upload(
    db: AsyncSession,
    *,
    course_id: UUID,
    lesson_id: UUID,
    payload: CourseResourceConfirmRequest,
    actor_id: UUID,
    storage: StorageService,
    settings: Settings,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Verify PDF magic bytes in B2 private bucket and attach resource to lesson."""
    await get_course_by_id_with_curriculum(db, course_id)
    lesson = (
        await db.execute(
            select(CourseLesson)
            .join(CourseModule, CourseLesson.module_id == CourseModule.id)
            .where(CourseLesson.id == lesson_id, CourseModule.course_id == course_id)
        )
    ).scalar_one_or_none()
    if lesson is None:
        raise NotFoundError("Course lesson not found", code="LESSON_NOT_FOUND")

    file_record = (
        await db.execute(
            select(FileRecord).where(
                FileRecord.id == payload.file_id,
                FileRecord.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    expected_prefix = f"courses/{course_id}/resources/"
    if file_record is None or not file_record.storage_key.startswith(expected_prefix):
        raise NotFoundError("Resource upload record not found", code="RESOURCE_FILE_NOT_FOUND")
    if file_record.upload_status != "PENDING":
        raise ConflictError(
            "Resource upload has already been processed",
            code="RESOURCE_ALREADY_PROCESSED",
        )

    head = await storage.head_object(
        bucket_type="PRIVATE",
        storage_key=file_record.storage_key,
    )
    if head.content_length <= 0 or head.content_length > settings.COURSE_RESOURCE_MAX_SIZE_BYTES:
        file_record.upload_status = "FAILED"
        await db.commit()
        raise ValidationAppError("Uploaded PDF size is invalid", code="INVALID_RESOURCE_SIZE")

    header_bytes = await storage.get_object_bytes(
        bucket_type="PRIVATE",
        storage_key=file_record.storage_key,
        byte_range="bytes=0-4",
    )
    if not header_bytes.startswith(b"%PDF-"):
        file_record.upload_status = "FAILED"
        await db.commit()
        raise ValidationAppError(
            "Uploaded file is not a valid PDF document",
            code="INVALID_PDF_MAGIC_BYTES",
        )

    file_record.size_bytes = head.content_length
    file_record.upload_status = "VERIFIED"
    file_record.verified_at = datetime.now(UTC)

    resource = CourseResource(
        id=uuid7(),
        lesson_id=lesson.id,
        file_id=file_record.id,
        title=payload.title.strip(),
        sort_order=payload.sort_order,
    )
    db.add(resource)
    await db.flush()

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.resource_attached",
        resource_type="course_resource",
        resource_id=str(resource.id),
        metadata={"course_id": str(course_id), "lesson_id": str(lesson.id)},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course_id)
    return to_admin_course_detail(reloaded, storage)


async def delete_resource(
    db: AsyncSession,
    *,
    course_id: UUID,
    resource_id: UUID,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCourseDetail:
    """Detach a PDF resource from a lesson and mark its FileRecord deleted."""
    await get_course_by_id_with_curriculum(db, course_id)
    stmt = (
        select(CourseResource)
        .join(CourseLesson, CourseResource.lesson_id == CourseLesson.id)
        .join(CourseModule, CourseLesson.module_id == CourseModule.id)
        .options(selectinload(CourseResource.file))
        .where(
            CourseResource.id == resource_id,
            CourseModule.course_id == course_id,
        )
    )
    resource = (await db.execute(stmt)).scalar_one_or_none()
    if resource is None:
        raise NotFoundError("Course resource not found", code="RESOURCE_NOT_FOUND")

    resource.file.upload_status = "DELETED"
    resource.file.deleted_at = datetime.now(UTC)
    await db.delete(resource)

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="course.resource_deleted",
        resource_type="course_resource",
        resource_id=str(resource_id),
        metadata={"course_id": str(course_id)},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await get_course_by_id_with_curriculum(db, course_id)
    return to_admin_course_detail(reloaded, storage)
