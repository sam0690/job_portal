from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.pagination import Page, PaginationParams, get_pagination_params
from app.core.rate_limit import stacked_rate_limit
from app.core.redis import get_redis
from app.core.storage import StorageDep
from app.modules.auth.dependencies import (
    AuthenticatedUser,
    get_optional_user,
    require_permission,
    require_user,
)
from app.modules.jobs.queries import PublicJobSearchFilters
from app.modules.jobs.schemas import (
    AdminJobResponse,
    JobCategoryResponse,
    JobCreateRequest,
    JobDetail,
    JobSummary,
    JobTransitionRequest,
    JobUpdateRequest,
)
from app.modules.jobs.service import (
    create_job,
    get_admin_job,
    get_public_job_by_slug,
    list_admin_jobs,
    list_job_categories,
    list_public_jobs,
    list_saved_jobs,
    record_job_view,
    save_job,
    soft_delete_job,
    transition_job_status,
    unsave_job,
    update_job,
)
from app.modules.users.permissions import Permission

router = APIRouter(tags=["jobs"])
JobsWriteUser = Annotated[
    AuthenticatedUser,
    Depends(require_permission(Permission.JOBS_WRITE.value)),
]


@router.get("/job-categories", response_model=list[JobCategoryResponse])
async def get_job_categories(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[JobCategoryResponse]:
    """List canonical job categories."""
    return await list_job_categories(db)


@router.get(
    "/jobs",
    response_model=Page[JobSummary],
    dependencies=stacked_rate_limit("public_search_jobs", burst=(30, 10), sustained=(120, 60)),
)
async def search_public_jobs(
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    params: Annotated[PaginationParams, Depends(get_pagination_params)],
    q: str | None = Query(default=None),
    location: str | None = Query(default=None),
    work_mode: str | None = Query(default=None),
    job_type: str | None = Query(default=None),
    experience_level: str | None = Query(default=None),
    category: str | None = Query(default=None),
    company_id: Annotated[UUID | None, Query()] = None,
    is_featured: bool | None = Query(default=None),
    skill: str | None = Query(default=None),
) -> Page[JobSummary]:
    """Search and filter published jobs."""
    filters = PublicJobSearchFilters(
        q=q,
        location=location,
        work_mode=work_mode,
        job_type=job_type,
        experience_level=experience_level,
        category=category,
        company_id=company_id,
        is_featured=is_featured,
        skill=skill,
        sort=params.sort,
    )
    return await list_public_jobs(db, filters=filters, params=params, storage=storage)


@router.get("/jobs/{slug}", response_model=JobDetail)
async def get_public_job(
    slug: str,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    current: Annotated[AuthenticatedUser | None, Depends(get_optional_user)],
) -> JobDetail:
    """Retrieve a published or expired job by slug."""
    viewer_id = current.user.id if current is not None else None
    return await get_public_job_by_slug(db, slug=slug, storage=storage, viewer_user_id=viewer_id)


@router.post("/jobs/{slug}/view", status_code=status.HTTP_204_NO_CONTENT)
async def track_job_view(
    slug: str,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    redis: Annotated[Redis, Depends(get_redis)],
    current: Annotated[AuthenticatedUser | None, Depends(get_optional_user)],
) -> Response:
    """Record a job view with Redis-backed unique visitor deduplication."""
    viewer_key = (
        f"user:{current.user.id}"
        if current is not None
        else f"ip:{request.client.host if request.client else 'unknown'}"
    )
    await record_job_view(db, slug=slug, redis=redis, viewer_key=viewer_key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/saved-jobs", response_model=Page[JobSummary])
async def get_saved_jobs(
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    params: Annotated[PaginationParams, Depends(get_pagination_params)],
) -> Page[JobSummary]:
    """List jobs bookmarked by the authenticated candidate."""
    return await list_saved_jobs(db, user_id=current.user.id, params=params, storage=storage)


@router.post("/saved-jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def bookmark_job(
    job_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Bookmark a published job."""
    await save_job(db, user_id=current.user.id, job_id=job_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/saved-jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_bookmark_job(
    job_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Remove a job bookmark."""
    await unsave_job(db, user_id=current.user.id, job_id=job_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/admin/jobs", response_model=Page[AdminJobResponse])
async def admin_list_jobs(
    _current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    params: Annotated[PaginationParams, Depends(get_pagination_params)],
    status_filter: str | None = Query(default=None, alias="status"),
    company_id: Annotated[UUID | None, Query()] = None,
    q: str | None = Query(default=None),
) -> Page[AdminJobResponse]:
    """List all jobs for admin management."""
    return await list_admin_jobs(
        db,
        params=params,
        storage=storage,
        status_filter=status_filter,
        company_id=company_id,
        q=q,
    )


@router.post(
    "/admin/jobs",
    response_model=AdminJobResponse,
    status_code=status.HTTP_201_CREATED,
)
async def admin_create_job(
    payload: JobCreateRequest,
    request: Request,
    current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
) -> AdminJobResponse:
    """Create a new job posting."""
    ip = request.client.host if request.client else None
    return await create_job(
        db,
        payload=payload,
        actor_id=current.user.id,
        storage=storage,
        ip_address=ip,
    )


@router.get("/admin/jobs/{job_id}", response_model=AdminJobResponse)
async def admin_get_job(
    job_id: UUID,
    _current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
) -> AdminJobResponse:
    """Get a single job posting for editing."""
    return await get_admin_job(db, job_id=job_id, storage=storage)


@router.patch("/admin/jobs/{job_id}", response_model=AdminJobResponse)
async def admin_update_job(
    job_id: UUID,
    payload: JobUpdateRequest,
    request: Request,
    current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
) -> AdminJobResponse:
    """Update a job posting."""
    ip = request.client.host if request.client else None
    return await update_job(
        db,
        job_id=job_id,
        payload=payload,
        actor_id=current.user.id,
        storage=storage,
        ip_address=ip,
    )


@router.post("/admin/jobs/{job_id}/transition", response_model=AdminJobResponse)
async def admin_transition_job(
    job_id: UUID,
    payload: JobTransitionRequest,
    request: Request,
    current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
) -> AdminJobResponse:
    """Transition a job posting's lifecycle status."""
    ip = request.client.host if request.client else None
    return await transition_job_status(
        db,
        job_id=job_id,
        payload=payload,
        actor_id=current.user.id,
        storage=storage,
        ip_address=ip,
    )


@router.delete("/admin/jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def admin_delete_job(
    job_id: UUID,
    request: Request,
    current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Soft-delete a job posting."""
    ip = request.client.host if request.client else None
    await soft_delete_job(
        db,
        job_id=job_id,
        actor_id=current.user.id,
        ip_address=ip,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
