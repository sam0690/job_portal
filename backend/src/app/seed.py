import asyncio
from datetime import UTC, datetime

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import create_db_engine_and_sessionmaker
from app.core.security import hash_password
from app.modules.audit.service import record_audit_event
from app.modules.users.models import User
from app.modules.users.permissions import UserRole

logger = structlog.get_logger(__name__)


async def seed_super_admin(db: AsyncSession, settings: Settings) -> tuple[User, bool]:
    """Idempotently create the initial SUPER_ADMIN user if not already present."""
    stmt = select(User).where(
        User.email == settings.SEED_SUPER_ADMIN_EMAIL.strip(),
        User.deleted_at.is_(None),
    )
    existing = (await db.execute(stmt)).scalar_one_or_none()
    if existing is not None:
        return existing, False

    user = User(
        email=settings.SEED_SUPER_ADMIN_EMAIL.strip(),
        password_hash=hash_password(settings.SEED_SUPER_ADMIN_PASSWORD),
        full_name=settings.SEED_SUPER_ADMIN_NAME.strip(),
        role=UserRole.SUPER_ADMIN.value,
        is_active=True,
        email_verified_at=datetime.now(UTC),
    )
    db.add(user)
    await db.flush()

    await record_audit_event(
        db,
        actor_id=None,
        action="system.super_admin_seeded",
        resource_type="user",
        resource_id=str(user.id),
        metadata={"email": user.email},
    )
    await db.commit()
    await db.refresh(user)
    return user, True


async def run_seed() -> None:
    """Run all idempotent database seeders."""
    settings = get_settings()
    engine, session_maker = create_db_engine_and_sessionmaker(settings)
    try:
        async with session_maker() as session:
            user, created = await seed_super_admin(session, settings)
            logger.info(
                "seed_super_admin_complete",
                email=user.email,
                created=created,
            )
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run_seed())
