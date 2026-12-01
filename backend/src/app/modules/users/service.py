from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import BadRequestError, ConflictError, NotFoundError
from app.core.pagination import Page, PaginationParams
from app.core.security import hash_password
from app.modules.audit.service import record_audit_event
from app.modules.users.models import User, UserPermission
from app.modules.users.permissions import UserRole
from app.modules.users.schemas import (
    AdminStaffResponse,
    CreateStaffRequest,
    UpdateStaffPermissionsRequest,
    UpdateStaffStatusRequest,
)


async def get_user_by_id(db: AsyncSession, user_id: UUID) -> User | None:
    """Fetch a non-deleted user by ID."""
    stmt = select(User).where(User.id == user_id, User.deleted_at.is_(None))
    return (await db.execute(stmt)).scalar_one_or_none()


async def get_active_user_by_email(db: AsyncSession, email: str) -> User | None:
    """Fetch a non-deleted user by case-insensitive email."""
    stmt = select(User).where(User.email == email.strip(), User.deleted_at.is_(None))
    return (await db.execute(stmt)).scalar_one_or_none()


async def get_user_permissions(db: AsyncSession, user_id: UUID) -> list[str]:
    """Return sorted permission names granted to a user."""
    stmt = (
        select(UserPermission.permission)
        .where(UserPermission.user_id == user_id)
        .order_by(UserPermission.permission.asc())
    )
    return list((await db.execute(stmt)).scalars().all())


async def _get_permissions_map(db: AsyncSession, user_ids: list[UUID]) -> dict[UUID, list[str]]:
    if not user_ids:
        return {}
    stmt = (
        select(UserPermission.user_id, UserPermission.permission)
        .where(UserPermission.user_id.in_(user_ids))
        .order_by(UserPermission.permission.asc())
    )
    mapping: dict[UUID, list[str]] = {uid: [] for uid in user_ids}
    for uid, perm in (await db.execute(stmt)).all():
        mapping[uid].append(perm)
    return mapping


def _to_staff_response(user: User, permissions: list[str]) -> AdminStaffResponse:
    return AdminStaffResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        phone=user.phone,
        role=user.role,
        is_active=user.is_active,
        email_verified_at=user.email_verified_at,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
        permissions=permissions,
    )


async def list_staff_users(
    db: AsyncSession,
    *,
    pagination: PaginationParams,
) -> Page[AdminStaffResponse]:
    """List internal ADMIN and SUPER_ADMIN staff accounts with their permissions."""
    staff_roles = (UserRole.ADMIN.value, UserRole.SUPER_ADMIN.value)
    base_filter = (User.role.in_(staff_roles), User.deleted_at.is_(None))

    count_stmt = select(func.count()).select_from(User).where(*base_filter)
    total_items = int((await db.execute(count_stmt)).scalar_one())

    items_stmt = (
        select(User)
        .where(*base_filter)
        .order_by(User.created_at.desc(), User.id.desc())
        .offset(pagination.offset)
        .limit(pagination.page_size)
    )
    users = list((await db.execute(items_stmt)).scalars().all())
    perms_map = await _get_permissions_map(db, [u.id for u in users])

    items = [_to_staff_response(user, perms_map.get(user.id, [])) for user in users]
    return Page.build(items, total_items=total_items, params=pagination)


async def create_staff_user(
    db: AsyncSession,
    *,
    actor_id: UUID,
    payload: CreateStaffRequest,
    ip_address: str | None = None,
) -> AdminStaffResponse:
    """Create a verified internal ADMIN user with initial permissions."""
    existing = await get_active_user_by_email(db, str(payload.email))
    if existing is not None:
        raise ConflictError(
            "An active account with this email already exists",
            code="EMAIL_ALREADY_EXISTS",
        )

    now = datetime.now(UTC)
    staff = User(
        email=str(payload.email).strip(),
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        phone=payload.phone.strip() if payload.phone else None,
        role=UserRole.ADMIN.value,
        is_active=True,
        email_verified_at=now,
    )
    db.add(staff)
    await db.flush()

    for perm in payload.permissions:
        db.add(UserPermission(user_id=staff.id, permission=perm, granted_by=actor_id))

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="staff.created",
        resource_type="user",
        resource_id=str(staff.id),
        metadata={"email": staff.email, "permissions": payload.permissions},
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(staff)
    return _to_staff_response(staff, list(payload.permissions))


async def update_staff_permissions(
    db: AsyncSession,
    *,
    actor_id: UUID,
    target_user_id: UUID,
    payload: UpdateStaffPermissionsRequest,
    ip_address: str | None = None,
) -> AdminStaffResponse:
    """Replace the permission set assigned to an ADMIN staff member."""
    target = await get_user_by_id(db, target_user_id)
    if target is None:
        raise NotFoundError("Staff user not found", code="USER_NOT_FOUND")
    if target.role != UserRole.ADMIN.value:
        raise BadRequestError(
            "Granular permissions can only be edited on ADMIN accounts",
            code="INVALID_TARGET_ROLE",
        )

    previous_permissions = await get_user_permissions(db, target.id)
    await db.execute(delete(UserPermission).where(UserPermission.user_id == target.id))
    for perm in payload.permissions:
        db.add(UserPermission(user_id=target.id, permission=perm, granted_by=actor_id))

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="staff.permissions_updated",
        resource_type="user",
        resource_id=str(target.id),
        metadata={
            "previous_permissions": previous_permissions,
            "new_permissions": payload.permissions,
        },
        ip_address=ip_address,
    )
    await db.commit()
    return _to_staff_response(target, list(payload.permissions))


async def update_staff_status(
    db: AsyncSession,
    *,
    actor_id: UUID,
    target_user_id: UUID,
    payload: UpdateStaffStatusRequest,
    ip_address: str | None = None,
) -> AdminStaffResponse:
    """Activate or deactivate an ADMIN staff account."""
    if actor_id == target_user_id:
        raise BadRequestError("You cannot change your own active status", code="SELF_ACTION_DENIED")

    target = await get_user_by_id(db, target_user_id)
    if target is None:
        raise NotFoundError("Staff user not found", code="USER_NOT_FOUND")
    if target.role != UserRole.ADMIN.value:
        raise BadRequestError(
            "Only ADMIN staff accounts can be toggled here",
            code="INVALID_TARGET_ROLE",
        )

    previous_status = target.is_active
    target.is_active = payload.is_active

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="staff.status_updated",
        resource_type="user",
        resource_id=str(target.id),
        metadata={"previous_is_active": previous_status, "is_active": payload.is_active},
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(target)
    permissions = await get_user_permissions(db, target.id)
    return _to_staff_response(target, permissions)
