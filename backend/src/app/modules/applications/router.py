from typing import Annotated
from uuid import UUID

from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import get_db
from app.core.pagination import Page, PaginationParams, get_pagination_params
from app.core.rate_limit import get_client_ip, rate_limit, stacked_rate_limit
from app.core.redis import get_arq_pool
from app.core.storage import ContentDisposition, StorageDep
from app.modules.applications.schemas import (
    AdminApplicationDetailResponse,
    AdminApplicationNotesUpdateRequest,
    AdminApplicationResponse,
    AdminApplicationStatusUpdateRequest,
    ApplicationCreateRequest,
    CandidateApplicationDetailResponse,
    CandidateApplicationResponse,
)
from app.modules.applications.service import (
    get_admin_application,
    get_admin_application_cv_download_url,
    get_my_application,
    list_admin_applications,
    list_my_applications,
    submit_application,
    update_admin_application_notes,
    update_admin_application_status,
    withdraw_my_application,
)
from app.modules.auth.dependencies import (
    AuthenticatedUser,
    get_app_settings,
    require_permission,
    require_user,
    require_verified_user,
)
from app.modules.documents.schemas import CVDownloadUrlResponse
from app.modules.users.permissions import Permission

router = APIRouter(tags=["applications"])

ApplicationsReadAdmin = Annotated[
    AuthenticatedUser,
    Depends(require_permission(Permission.APPLICATIONS_READ.value)),
]
CandidatesViewCVAdmin = Annotated[
    AuthenticatedUser,
    Depends(require_permission(Permission.CANDIDATES_VIEW_CV.value)),
]


@router.post(
    "/applications",
    response_model=CandidateApplicationResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=stacked_rate_limit(
        "job_apply", burst=(5, 60), sustained=(30, 3600), key_by="user"
    ),
)
async def create_job_application(
    payload: ApplicationCreateRequest,
    current: Annotated[AuthenticatedUser, Depends(require_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
) -> CandidateApplicationResponse:
    """Submit a job application using one of the candidate's verified CVs."""
    return await submit_application(db, user=current.user, payload=payload, arq_pool=arq_pool)


@router.get("/applications/me", response_model=Page[CandidateApplicationResponse])
async def get_my_applications(
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    params: Annotated[PaginationParams, Depends(get_pagination_params)],
    status_filter: str | None = Query(default=None, alias="status"),
) -> Page[CandidateApplicationResponse]:
    """List the authenticated candidate's job applications."""
    return await list_my_applications(
        db,
        user_id=current.user.id,
        params=params,
        status_filter=status_filter,
    )


@router.get(
    "/applications/me/{application_id}",
    response_model=CandidateApplicationDetailResponse,
)
async def get_my_application_detail(
    application_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CandidateApplicationDetailResponse:
    """Retrieve a single candidate application with its status history timeline."""
    return await get_my_application(db, user_id=current.user.id, application_id=application_id)


@router.post(
    "/applications/me/{application_id}/withdraw",
    response_model=CandidateApplicationResponse,
)
async def withdraw_application(
    application_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CandidateApplicationResponse:
    """Withdraw an active job application."""
    return await withdraw_my_application(db, user_id=current.user.id, application_id=application_id)


@router.get("/admin/applications", response_model=Page[AdminApplicationResponse])
async def admin_list_applications(
    _current: ApplicationsReadAdmin,
    db: Annotated[AsyncSession, Depends(get_db)],
    params: Annotated[PaginationParams, Depends(get_pagination_params)],
    job_id: Annotated[UUID | None, Query()] = None,
    status_filter: str | None = Query(default=None, alias="status"),
    q: str | None = Query(default=None),
) -> Page[AdminApplicationResponse]:
    """List and filter all job applications for internal admin review."""
    return await list_admin_applications(
        db,
        params=params,
        job_id=job_id,
        status_filter=status_filter,
        q=q,
    )


@router.get(
    "/admin/applications/{application_id}",
    response_model=AdminApplicationDetailResponse,
)
async def admin_get_application(
    application_id: UUID,
    _current: ApplicationsReadAdmin,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminApplicationDetailResponse:
    """Retrieve full application details and status history for an admin."""
    return await get_admin_application(db, application_id=application_id)


@router.patch(
    "/admin/applications/{application_id}/status",
    response_model=AdminApplicationDetailResponse,
)
async def admin_update_application_status(
    application_id: UUID,
    payload: AdminApplicationStatusUpdateRequest,
    request: Request,
    current: ApplicationsReadAdmin,
    db: Annotated[AsyncSession, Depends(get_db)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
) -> AdminApplicationDetailResponse:
    """Transition an application's hiring status with audit log and email notification."""
    return await update_admin_application_status(
        db,
        admin_user=current.user,
        application_id=application_id,
        payload=payload,
        ip_address=get_client_ip(request),
        arq_pool=arq_pool,
    )


@router.patch(
    "/admin/applications/{application_id}/notes",
    response_model=AdminApplicationDetailResponse,
)
async def admin_update_application_notes(
    application_id: UUID,
    payload: AdminApplicationNotesUpdateRequest,
    request: Request,
    current: ApplicationsReadAdmin,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminApplicationDetailResponse:
    """Update internal recruiter notes on an application."""
    return await update_admin_application_notes(
        db,
        admin_user=current.user,
        application_id=application_id,
        internal_notes=payload.internal_notes,
        ip_address=get_client_ip(request),
    )


@router.get(
    "/admin/applications/{application_id}/cv/download-url",
    response_model=CVDownloadUrlResponse,
    dependencies=[Depends(rate_limit("admin_cv_download", max_requests=20, window_seconds=60))],
)
async def admin_download_application_cv(
    application_id: UUID,
    request: Request,
    current: CandidatesViewCVAdmin,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    settings: Annotated[Settings, Depends(get_app_settings)],
    disposition: ContentDisposition = Query(default="attachment"),
) -> CVDownloadUrlResponse:
    """Generate a short-lived presigned GET URL for an applicant's CV and record an audit log."""
    return await get_admin_application_cv_download_url(
        db,
        admin_user=current.user,
        application_id=application_id,
        storage=storage,
        settings=settings,
        ip_address=get_client_ip(request),
        disposition=disposition,
    )
