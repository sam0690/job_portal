from typing import Annotated
from uuid import UUID

from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import get_db
from app.core.rate_limit import rate_limit, stacked_rate_limit
from app.core.redis import get_arq_pool
from app.core.storage import ContentDisposition, StorageDep
from app.modules.auth.dependencies import AuthenticatedUser, get_app_settings, require_user
from app.modules.documents.schemas import (
    CandidateCVResponse,
    CVDownloadUrlResponse,
    CVUploadIntentRequest,
    CVUploadIntentResponse,
)
from app.modules.documents.service import (
    confirm_cv_upload,
    create_cv_upload_intent,
    get_cv_download_url,
    list_candidate_cvs,
    set_default_cv,
    soft_delete_cv,
)

router = APIRouter(prefix="/cvs", tags=["cvs"])


@router.get("", response_model=list[CandidateCVResponse])
async def list_my_cvs(
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[CandidateCVResponse]:
    """List all active CVs belonging to the authenticated candidate."""
    return await list_candidate_cvs(db, user_id=current.user.id)


@router.post(
    "/upload-url",
    response_model=CVUploadIntentResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=stacked_rate_limit(
        "cv_upload", burst=(5, 60), sustained=(20, 3600), key_by="user"
    ),
)
async def request_cv_upload_url(
    payload: CVUploadIntentRequest,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> CVUploadIntentResponse:
    """Create a PENDING CV upload record and return a presigned B2 PUT URL."""
    return await create_cv_upload_intent(
        db,
        user_id=current.user.id,
        payload=payload,
        storage=storage,
        settings=settings,
    )


@router.post("/{cv_id}/confirm", response_model=CandidateCVResponse)
async def confirm_my_cv_upload(
    cv_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> CandidateCVResponse:
    """Verify uploaded PDF bytes in Backblaze B2 and mark the CV as VERIFIED."""
    return await confirm_cv_upload(
        db,
        user_id=current.user.id,
        cv_id=cv_id,
        storage=storage,
        settings=settings,
    )


@router.get(
    "/{cv_id}/download-url",
    response_model=CVDownloadUrlResponse,
    dependencies=[Depends(rate_limit("cv_download", max_requests=20, window_seconds=60))],
)
async def get_my_cv_download_url(
    cv_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    settings: Annotated[Settings, Depends(get_app_settings)],
    disposition: ContentDisposition = Query(default="attachment"),
) -> CVDownloadUrlResponse:
    """Generate a short-lived presigned GET URL for downloading or previewing a verified CV."""
    return await get_cv_download_url(
        db,
        user_id=current.user.id,
        cv_id=cv_id,
        storage=storage,
        settings=settings,
        disposition=disposition,
    )


@router.get(
    "/{cv_id}/preview-url",
    response_model=CVDownloadUrlResponse,
    dependencies=[Depends(rate_limit("cv_download", max_requests=20, window_seconds=60))],
)
async def get_my_cv_preview_url(
    cv_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> CVDownloadUrlResponse:
    """Generate a short-lived presigned GET URL with inline disposition for previewing a verified CV."""
    return await get_cv_download_url(
        db,
        user_id=current.user.id,
        cv_id=cv_id,
        storage=storage,
        settings=settings,
        disposition="inline",
    )


@router.patch("/{cv_id}/default", response_model=CandidateCVResponse)
async def set_my_default_cv(
    cv_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CandidateCVResponse:
    """Set a verified CV as the candidate's default CV."""
    return await set_default_cv(db, user_id=current.user.id, cv_id=cv_id)


@router.delete("/{cv_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_my_cv(
    cv_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
) -> Response:
    """Soft-delete a CV and enqueue background removal from Backblaze B2."""
    await soft_delete_cv(db, user_id=current.user.id, cv_id=cv_id, arq_pool=arq_pool)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
