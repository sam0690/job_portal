from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.pagination import Page, PaginationParams, get_pagination_params
from app.modules.audit.schemas import AuditLogResponse
from app.modules.audit.service import list_audit_logs
from app.modules.auth.dependencies import AuthenticatedUser, require_permission
from app.modules.users.permissions import Permission

router = APIRouter(prefix="/admin/audit-logs", tags=["Admin Audit Logs"])


@router.get("", response_model=Page[AuditLogResponse])
async def get_audit_logs(
    _actor: Annotated[AuthenticatedUser, Depends(require_permission(Permission.AUDIT_READ))],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination_params)],
    actor_id: Annotated[UUID | None, Query()] = None,
    action: Annotated[str | None, Query()] = None,
    resource_type: Annotated[str | None, Query()] = None,
) -> Page[AuditLogResponse]:
    """Return paginated immutable audit log entries."""
    return await list_audit_logs(
        db,
        pagination=pagination,
        actor_id=actor_id,
        action=action,
        resource_type=resource_type,
    )
