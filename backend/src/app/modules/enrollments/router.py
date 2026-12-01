from typing import Annotated
from uuid import UUID

from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import get_db
from app.core.redis import get_arq_pool
from app.core.storage import StorageService, get_storage_service
from app.modules.auth.dependencies import AuthenticatedUser, get_app_settings, require_user
from app.modules.enrollments import service
from app.modules.enrollments.schemas import (
    EnrollmentItem,
    LearningCourseResponse,
    LessonProgressResponse,
)

router = APIRouter(tags=["enrollments"])


def _client_ip(request: Request) -> str | None:
    if request.client is None:
        return None
    return request.client.host


@router.post(
    "/courses/{course_id}/enroll",
    response_model=EnrollmentItem,
    status_code=status.HTTP_201_CREATED,
)
async def enroll_in_free_course(
    course_id: UUID,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
    settings: Annotated[Settings, Depends(get_app_settings)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
) -> EnrollmentItem:
    """Enroll the authenticated user in a published free course."""
    return await service.enroll_in_free_course(
        db,
        course_id=course_id,
        user=current.user,
        storage=storage,
        settings=settings,
        arq_pool=arq_pool,
        ip_address=_client_ip(request),
    )


@router.get("/enrollments/me", response_model=list[EnrollmentItem])
async def list_my_enrollments(
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
) -> list[EnrollmentItem]:
    """List the authenticated user's course enrollments."""
    return await service.list_my_enrollments(
        db,
        user_id=current.user.id,
        storage=storage,
    )


@router.get(
    "/enrollments/me/courses/{course_slug}",
    response_model=LearningCourseResponse,
)
async def get_my_learning_course(
    course_slug: str,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
) -> LearningCourseResponse:
    """Load curriculum and progress state for an actively enrolled student."""
    return await service.get_learning_course(
        db,
        user_id=current.user.id,
        course_slug=course_slug,
        storage=storage,
    )


@router.post(
    "/enrollments/me/courses/{course_id}/lessons/{lesson_id}/complete",
    response_model=LessonProgressResponse,
)
async def mark_lesson_complete(
    course_id: UUID,
    lesson_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[AuthenticatedUser, Depends(require_user)],
) -> LessonProgressResponse:
    """Mark a lesson as completed for the authenticated student."""
    return await service.set_lesson_completion(
        db,
        user_id=current.user.id,
        course_id=course_id,
        lesson_id=lesson_id,
        completed=True,
    )


@router.delete(
    "/enrollments/me/courses/{course_id}/lessons/{lesson_id}/complete",
    response_model=LessonProgressResponse,
)
async def unmark_lesson_complete(
    course_id: UUID,
    lesson_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current: Annotated[AuthenticatedUser, Depends(require_user)],
) -> LessonProgressResponse:
    """Mark a lesson as incomplete for the authenticated student."""
    return await service.set_lesson_completion(
        db,
        user_id=current.user.id,
        course_id=course_id,
        lesson_id=lesson_id,
        completed=False,
    )
