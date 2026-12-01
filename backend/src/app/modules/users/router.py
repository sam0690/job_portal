from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.pagination import Page, PaginationParams, get_pagination_params
from app.core.rate_limit import get_client_ip
from app.modules.auth.dependencies import AuthenticatedUser, require_super_admin
from app.modules.users.permissions import ALL_PERMISSIONS
from app.modules.users.schemas import (
    AdminStaffResponse,
    CreateStaffRequest,
    UpdateStaffPermissionsRequest,
    UpdateStaffStatusRequest,
)
from app.modules.users.service import (
    create_staff_user,
    list_staff_users,
    update_staff_permissions,
    update_staff_status,
)

router = APIRouter(prefix="/admin/staff", tags=["Admin Staff & RBAC"])


@router.get("/permissions", response_model=list[str])
async def list_available_permissions(
    _actor: Annotated[AuthenticatedUser, Depends(require_super_admin)],
) -> list[str]:
    """Return the canonical list of assignable staff permissions."""
    return sorted(ALL_PERMISSIONS)


@router.get("", response_model=Page[AdminStaffResponse])
async def get_staff_users(
    _actor: Annotated[AuthenticatedUser, Depends(require_super_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination_params)],
) -> Page[AdminStaffResponse]:
    """List internal ADMIN and SUPER_ADMIN staff accounts."""
    return await list_staff_users(db, pagination=pagination)


@router.post("", response_model=AdminStaffResponse, status_code=status.HTTP_201_CREATED)
async def create_staff(
    request: Request,
    payload: CreateStaffRequest,
    actor: Annotated[AuthenticatedUser, Depends(require_super_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminStaffResponse:
    """Create a new internal ADMIN staff member with specified permissions."""
    return await create_staff_user(
        db,
        actor_id=actor.user.id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.put("/{user_id}/permissions", response_model=AdminStaffResponse)
async def set_staff_permissions(
    request: Request,
    user_id: UUID,
    payload: UpdateStaffPermissionsRequest,
    actor: Annotated[AuthenticatedUser, Depends(require_super_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminStaffResponse:
    """Replace the granular permission set assigned to an ADMIN user."""
    return await update_staff_permissions(
        db,
        actor_id=actor.user.id,
        target_user_id=user_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.patch("/{user_id}/status", response_model=AdminStaffResponse)
async def set_staff_status(
    request: Request,
    user_id: UUID,
    payload: UpdateStaffStatusRequest,
    actor: Annotated[AuthenticatedUser, Depends(require_super_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminStaffResponse:
    """Activate or deactivate an internal ADMIN staff account."""
    return await update_staff_status(
        db,
        actor_id=actor.user.id,
        target_user_id=user_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
