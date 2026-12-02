from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import get_db
from app.core.pagination import Page, PaginationParams, get_pagination_params
from app.core.rate_limit import stacked_rate_limit
from app.core.storage import StorageService, get_storage_service
from app.modules.auth.dependencies import (
    AuthenticatedUser,
    get_app_settings,
    get_optional_user,
    require_permission,
    require_user,
)
from app.modules.courses import service
from app.modules.courses.schemas import (
    AdminCourseDetail,
    CourseCreateRequest,
    CourseDetail,
    CourseLessonContentResponse,
    CourseLessonCreateRequest,
    CourseLessonUpdateRequest,
    CourseModuleCreateRequest,
    CourseModuleUpdateRequest,
    CourseResourceConfirmRequest,
    CourseResourceDownloadResponse,
    CourseResourceUploadIntentRequest,
    CourseSummary,
    CourseThumbnailConfirmRequest,
    CourseThumbnailUploadIntentRequest,
    CourseUpdateRequest,
    CourseUploadIntentResponse,
)
from app.modules.users.permissions import Permission

router = APIRouter(tags=["courses"])


def _client_ip(request: Request) -> str | None:
    if request.client is None:
        return None
    return request.client.host


# ---------------------------------------------------------------------------
# Public & Student-Gated Course Endpoints
# ---------------------------------------------------------------------------


@router.get(
    "/courses",
    response_model=Page[CourseSummary],
    dependencies=stacked_rate_limit("public_search_courses", burst=(30, 10), sustained=(120, 60)),
)
async def list_public_courses(
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    params: Annotated[PaginationParams, Depends(get_pagination_params)],
    q: str | None = Query(default=None, max_length=120),
    is_free: bool | None = Query(default=None),
    category: str | None = Query(default=None, max_length=100),
    level: str | None = Query(default=None, max_length=50),
) -> Page[CourseSummary]:
    """Browse published courses with search and filtering."""
    return await service.list_public_courses(
        db,
        params=params,
        storage=storage,
        q=q,
        is_free=is_free,
        category=category,
        level=level,
    )


@router.get("/courses/{slug}", response_model=CourseDetail)
async def get_public_course(
    slug: str,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
) -> CourseDetail:
    """Retrieve a published course's public detail and curriculum outline."""
    return await service.get_public_course_by_slug(db, slug, storage)


@router.get(
    "/courses/{slug}/lessons/{lesson_id}",
    response_model=CourseLessonContentResponse,
)
async def get_course_lesson_content(
    slug: str,
    lesson_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    viewer: Annotated[AuthenticatedUser | None, Depends(get_optional_user)],
) -> CourseLessonContentResponse:
    """Return full lesson content for preview lessons or actively enrolled students."""
    return await service.get_lesson_content_for_viewer(
        db,
        slug=slug,
        lesson_id=lesson_id,
        viewer_user_id=viewer.user.id if viewer else None,
    )


@router.get(
    "/courses/{course_id}/resources/{resource_id}/download-url",
    response_model=CourseResourceDownloadResponse,
)
async def get_course_resource_download(
    course_id: UUID,
    resource_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> CourseResourceDownloadResponse:
    """Issue a short-lived presigned GET URL for a private PDF (requires ACTIVE enrollment)."""
    return await service.get_course_resource_download_url(
        db,
        course_id=course_id,
        resource_id=resource_id,
        user_id=current.user.id,
        storage=storage,
        settings=settings,
    )


# ---------------------------------------------------------------------------
# Admin Course & Curriculum Management Endpoints
# ---------------------------------------------------------------------------


@router.get("/admin/courses", response_model=Page[CourseSummary])
async def list_admin_courses(
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    params: Annotated[PaginationParams, Depends(get_pagination_params)],
    _admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
    q: str | None = Query(default=None, max_length=120),
) -> Page[CourseSummary]:
    """List all non-deleted courses for admin management."""
    return await service.list_admin_courses(db, params=params, storage=storage, q=q)


@router.post(
    "/admin/courses",
    response_model=AdminCourseDetail,
    status_code=status.HTTP_201_CREATED,
)
async def create_admin_course(
    payload: CourseCreateRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Create a new draft course."""
    return await service.create_admin_course(
        db,
        payload=payload,
        actor_id=admin.user.id,
        storage=storage,
        ip_address=_client_ip(request),
    )


@router.get("/admin/courses/{course_id}", response_model=AdminCourseDetail)
async def get_admin_course(
    course_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    _admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Get full course detail and curriculum for admin editing."""
    course = await service.get_course_by_id_with_curriculum(db, course_id)
    return service.to_admin_course_detail(course, storage)


@router.patch("/admin/courses/{course_id}", response_model=AdminCourseDetail)
async def update_admin_course(
    course_id: UUID,
    payload: CourseUpdateRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Update course metadata, pricing, or publish state."""
    return await service.update_admin_course(
        db,
        course_id=course_id,
        payload=payload,
        actor_id=admin.user.id,
        storage=storage,
        ip_address=_client_ip(request),
    )


@router.delete("/admin/courses/{course_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_admin_course(
    course_id: UUID,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> None:
    """Soft-delete a course."""
    await service.delete_admin_course(
        db,
        course_id=course_id,
        actor_id=admin.user.id,
        ip_address=_client_ip(request),
    )


@router.post(
    "/admin/courses/{course_id}/thumbnail/upload-url",
    response_model=CourseUploadIntentResponse,
)
async def create_thumbnail_upload_url(
    course_id: UUID,
    payload: CourseThumbnailUploadIntentRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    settings: Annotated[Settings, Depends(get_app_settings)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> CourseUploadIntentResponse:
    """Request a presigned PUT URL for uploading a course thumbnail."""
    return await service.create_thumbnail_upload_intent(
        db,
        course_id=course_id,
        actor_id=admin.user.id,
        payload=payload,
        storage=storage,
        settings=settings,
    )


@router.post(
    "/admin/courses/{course_id}/thumbnail/confirm",
    response_model=AdminCourseDetail,
)
async def confirm_thumbnail_upload(
    course_id: UUID,
    payload: CourseThumbnailConfirmRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    settings: Annotated[Settings, Depends(get_app_settings)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Verify uploaded thumbnail bytes and attach it to the course."""
    return await service.confirm_thumbnail_upload(
        db,
        course_id=course_id,
        file_id=payload.file_id,
        actor_id=admin.user.id,
        storage=storage,
        settings=settings,
        ip_address=_client_ip(request),
    )


@router.post(
    "/admin/courses/{course_id}/modules",
    response_model=AdminCourseDetail,
    status_code=status.HTTP_201_CREATED,
)
async def create_module(
    course_id: UUID,
    payload: CourseModuleCreateRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Add a module to a course."""
    return await service.create_module(
        db,
        course_id=course_id,
        payload=payload,
        actor_id=admin.user.id,
        storage=storage,
        ip_address=_client_ip(request),
    )


@router.patch(
    "/admin/courses/{course_id}/modules/{module_id}",
    response_model=AdminCourseDetail,
)
async def update_module(
    course_id: UUID,
    module_id: UUID,
    payload: CourseModuleUpdateRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Update a course module."""
    return await service.update_module(
        db,
        course_id=course_id,
        module_id=module_id,
        payload=payload,
        actor_id=admin.user.id,
        storage=storage,
        ip_address=_client_ip(request),
    )


@router.delete(
    "/admin/courses/{course_id}/modules/{module_id}",
    response_model=AdminCourseDetail,
)
async def delete_module(
    course_id: UUID,
    module_id: UUID,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Delete a course module and all of its lessons."""
    return await service.delete_module(
        db,
        course_id=course_id,
        module_id=module_id,
        actor_id=admin.user.id,
        storage=storage,
        ip_address=_client_ip(request),
    )


@router.post(
    "/admin/courses/{course_id}/modules/{module_id}/lessons",
    response_model=AdminCourseDetail,
    status_code=status.HTTP_201_CREATED,
)
async def create_lesson(
    course_id: UUID,
    module_id: UUID,
    payload: CourseLessonCreateRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Add a lesson to a module."""
    return await service.create_lesson(
        db,
        course_id=course_id,
        module_id=module_id,
        payload=payload,
        actor_id=admin.user.id,
        storage=storage,
        ip_address=_client_ip(request),
    )


@router.patch(
    "/admin/courses/{course_id}/lessons/{lesson_id}",
    response_model=AdminCourseDetail,
)
async def update_lesson(
    course_id: UUID,
    lesson_id: UUID,
    payload: CourseLessonUpdateRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Update a lesson."""
    return await service.update_lesson(
        db,
        course_id=course_id,
        lesson_id=lesson_id,
        payload=payload,
        actor_id=admin.user.id,
        storage=storage,
        ip_address=_client_ip(request),
    )


@router.delete(
    "/admin/courses/{course_id}/lessons/{lesson_id}",
    response_model=AdminCourseDetail,
)
async def delete_lesson(
    course_id: UUID,
    lesson_id: UUID,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Delete a lesson."""
    return await service.delete_lesson(
        db,
        course_id=course_id,
        lesson_id=lesson_id,
        actor_id=admin.user.id,
        storage=storage,
        ip_address=_client_ip(request),
    )


@router.post(
    "/admin/courses/{course_id}/lessons/{lesson_id}/resources/upload-url",
    response_model=CourseUploadIntentResponse,
)
async def create_resource_upload_url(
    course_id: UUID,
    lesson_id: UUID,
    payload: CourseResourceUploadIntentRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    settings: Annotated[Settings, Depends(get_app_settings)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> CourseUploadIntentResponse:
    """Request a presigned PUT URL for a private PDF resource."""
    return await service.create_resource_upload_intent(
        db,
        course_id=course_id,
        lesson_id=lesson_id,
        actor_id=admin.user.id,
        payload=payload,
        storage=storage,
        settings=settings,
    )


@router.post(
    "/admin/courses/{course_id}/lessons/{lesson_id}/resources/confirm",
    response_model=AdminCourseDetail,
)
async def confirm_resource_upload(
    course_id: UUID,
    lesson_id: UUID,
    payload: CourseResourceConfirmRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    settings: Annotated[Settings, Depends(get_app_settings)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Verify uploaded PDF bytes and attach the resource to the lesson."""
    return await service.confirm_resource_upload(
        db,
        course_id=course_id,
        lesson_id=lesson_id,
        payload=payload,
        actor_id=admin.user.id,
        storage=storage,
        settings=settings,
        ip_address=_client_ip(request),
    )


@router.delete(
    "/admin/courses/{course_id}/resources/{resource_id}",
    response_model=AdminCourseDetail,
)
async def delete_resource(
    course_id: UUID,
    resource_id: UUID,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    admin: Annotated[AuthenticatedUser, Depends(require_permission(Permission.COURSES_WRITE))],
) -> AdminCourseDetail:
    """Remove a PDF resource from a lesson."""
    return await service.delete_resource(
        db,
        course_id=course_id,
        resource_id=resource_id,
        actor_id=admin.user.id,
        storage=storage,
        ip_address=_client_ip(request),
    )
