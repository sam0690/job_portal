from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.pagination import Page, PaginationParams
from app.modules.audit.models import AuditLog
from app.modules.audit.schemas import AuditLogResponse


async def record_audit_event(
    db: AsyncSession,
    *,
    actor_id: UUID | None,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    metadata: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    """Append an immutable audit log entry within the caller's database transaction."""
    entry = AuditLog(
        actor_id=actor_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        metadata_json=metadata or {},
        ip_address=ip_address,
    )
    db.add(entry)
    await db.flush()
    return entry


async def list_audit_logs(
    db: AsyncSession,
    *,
    pagination: PaginationParams,
    actor_id: UUID | None = None,
    action: str | None = None,
    resource_type: str | None = None,
) -> Page[AuditLogResponse]:
    """Return paginated audit log entries ordered newest-first with optional filters."""
    filters = []
    if actor_id is not None:
        filters.append(AuditLog.actor_id == actor_id)
    if action:
        filters.append(AuditLog.action == action.strip())
    if resource_type:
        filters.append(AuditLog.resource_type == resource_type.strip())

    count_stmt = select(func.count()).select_from(AuditLog)
    items_stmt = select(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id.desc())

    for condition in filters:
        count_stmt = count_stmt.where(condition)
        items_stmt = items_stmt.where(condition)

    total_items = int((await db.execute(count_stmt)).scalar_one())
    rows = (
        (await db.execute(items_stmt.offset(pagination.offset).limit(pagination.page_size)))
        .scalars()
        .all()
    )

    items = [AuditLogResponse.model_validate(row) for row in rows]
    return Page.build(items, total_items=total_items, params=pagination)
