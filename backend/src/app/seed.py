import asyncio
from datetime import UTC, datetime

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import create_db_engine_and_sessionmaker
from app.core.security import hash_password
from app.modules.audit.service import record_audit_event
from app.modules.candidates.models import Skill
from app.modules.users.models import User
from app.modules.users.permissions import UserRole

logger = structlog.get_logger(__name__)

BASE_SKILLS: tuple[tuple[str, str], ...] = (
    ("Python", "python"),
    ("TypeScript", "typescript"),
    ("JavaScript", "javascript"),
    ("React", "react"),
    ("Next.js", "nextjs"),
    ("FastAPI", "fastapi"),
    ("Django", "django"),
    ("Node.js", "nodejs"),
    ("PostgreSQL", "postgresql"),
    ("Redis", "redis"),
    ("Docker", "docker"),
    ("Kubernetes", "kubernetes"),
    ("AWS", "aws"),
    ("Linux", "linux"),
    ("Git", "git"),
    ("CI/CD", "ci-cd"),
    ("GraphQL", "graphql"),
    ("REST APIs", "rest-apis"),
    ("SQL", "sql"),
    ("Tailwind CSS", "tailwind-css"),
    ("HTML & CSS", "html-css"),
    ("Java", "java"),
    ("Go", "go"),
    ("C#", "csharp"),
    ("Machine Learning", "machine-learning"),
    ("Data Analysis", "data-analysis"),
    ("UI/UX Design", "ui-ux-design"),
    ("Figma", "figma"),
    ("Product Management", "product-management"),
    ("Project Management", "project-management"),
    ("Agile / Scrum", "agile-scrum"),
    ("QA & Testing", "qa-testing"),
    ("Playwright", "playwright"),
    ("Cybersecurity", "cybersecurity"),
    ("DevOps", "devops"),
)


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


async def seed_skills(db: AsyncSession) -> int:
    """Idempotently seed canonical skills taxonomy, returning count of newly added rows."""
    existing_slugs = set((await db.execute(select(Skill.slug))).scalars().all())
    added = 0
    for name, slug in BASE_SKILLS:
        if slug in existing_slugs:
            continue
        db.add(Skill(name=name, slug=slug))
        added += 1
    if added > 0:
        await db.commit()
    return added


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
            skills_added = await seed_skills(session)
            logger.info("seed_skills_complete", added=skills_added)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run_seed())
