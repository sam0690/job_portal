from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import get_db
from app.core.pagination import Page, PaginationParams, get_pagination_params
from app.core.storage import StorageDep
from app.modules.auth.dependencies import (
    AuthenticatedUser,
    get_app_settings,
    require_permission,
)
from app.modules.companies.schemas import (
    AdminCompanyResponse,
    CompanyCreateRequest,
    CompanyLogoUploadIntentRequest,
    CompanyLogoUploadIntentResponse,
    CompanyPublicDetail,
    CompanyUpdateRequest,
)
from app.modules.companies.service import (
    confirm_logo_upload,
    create_company,
    create_logo_upload_intent,
    get_admin_company,
    get_public_company_by_slug,
    list_admin_companies,
    soft_delete_company,
    update_company,
)
from app.modules.users.permissions import Permission

router = APIRouter(tags=["companies"])
JobsWriteUser = Annotated[
    AuthenticatedUser,
    Depends(require_permission(Permission.JOBS_WRITE.value)),
]


@router.get("/companies/{slug}", response_model=CompanyPublicDetail)
async def get_public_company(
    slug: str,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
) -> CompanyPublicDetail:
    """Return public company profile and currently published open roles."""
    return await get_public_company_by_slug(db, slug=slug, storage=storage)


@router.get("/admin/companies", response_model=Page[AdminCompanyResponse])
async def admin_list_companies(
    _current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    params: Annotated[PaginationParams, Depends(get_pagination_params)],
    q: str | None = Query(default=None),
) -> Page[AdminCompanyResponse]:
    """List active companies for admin management."""
    return await list_admin_companies(db, params=params, storage=storage, q=q)


@router.post(
    "/admin/companies",
    response_model=AdminCompanyResponse,
    status_code=status.HTTP_201_CREATED,
)
async def admin_create_company(
    payload: CompanyCreateRequest,
    request: Request,
    current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
) -> AdminCompanyResponse:
    """Create a new company profile."""
    ip = request.client.host if request.client else None
    return await create_company(
        db,
        payload=payload,
        actor_id=current.user.id,
        storage=storage,
        ip_address=ip,
    )


@router.get("/admin/companies/{company_id}", response_model=AdminCompanyResponse)
async def admin_get_company(
    company_id: UUID,
    _current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
) -> AdminCompanyResponse:
    """Retrieve a single company profile."""
    return await get_admin_company(db, company_id=company_id, storage=storage)


@router.patch("/admin/companies/{company_id}", response_model=AdminCompanyResponse)
async def admin_update_company(
    company_id: UUID,
    payload: CompanyUpdateRequest,
    request: Request,
    current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
) -> AdminCompanyResponse:
    """Update a company profile."""
    ip = request.client.host if request.client else None
    return await update_company(
        db,
        company_id=company_id,
        payload=payload,
        actor_id=current.user.id,
        storage=storage,
        ip_address=ip,
    )


@router.delete("/admin/companies/{company_id}", status_code=status.HTTP_204_NO_CONTENT)
async def admin_delete_company(
    company_id: UUID,
    request: Request,
    current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Soft-delete a company profile."""
    ip = request.client.host if request.client else None
    await soft_delete_company(
        db,
        company_id=company_id,
        actor_id=current.user.id,
        ip_address=ip,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/admin/companies/{company_id}/logo/upload-url",
    response_model=CompanyLogoUploadIntentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def admin_request_logo_upload_url(
    company_id: UUID,
    payload: CompanyLogoUploadIntentRequest,
    current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> CompanyLogoUploadIntentResponse:
    """Generate a presigned B2 PUT URL for uploading a company logo."""
    return await create_logo_upload_intent(
        db,
        company_id=company_id,
        actor_id=current.user.id,
        payload=payload,
        storage=storage,
        settings=settings,
    )


@router.post(
    "/admin/companies/{company_id}/logo/{file_id}/confirm",
    response_model=AdminCompanyResponse,
)
async def admin_confirm_logo_upload(
    company_id: UUID,
    file_id: UUID,
    request: Request,
    current: JobsWriteUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: StorageDep,
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> AdminCompanyResponse:
    """Verify uploaded logo bytes in B2 and attach the logo to the company."""
    ip = request.client.host if request.client else None
    return await confirm_logo_upload(
        db,
        company_id=company_id,
        file_id=file_id,
        actor_id=current.user.id,
        storage=storage,
        settings=settings,
        ip_address=ip,
    )
