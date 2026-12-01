from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import selectinload

from app.modules.candidates.models import Skill
from app.modules.companies.models import Company
from app.modules.jobs.models import Job, JobCategory, JobSkill


@dataclass(frozen=True, slots=True)
class PublicJobSearchFilters:
    """Validated query filters for the public job board."""

    q: str | None = None
    location: str | None = None
    work_mode: str | None = None
    job_type: str | None = None
    experience_level: str | None = None
    category: str | None = None
    company_id: UUID | None = None
    is_featured: bool | None = None
    skill: str | None = None
    sort: str | None = None


def build_public_jobs_query(
    filters: PublicJobSearchFilters,
) -> tuple[Select[int], Select[Job]]:
    """Build count and data queries for published jobs using PostgreSQL FTS + pg_trgm."""
    conditions = [
        Job.status == "PUBLISHED",
        Job.deleted_at.is_(None),
        Company.deleted_at.is_(None),
    ]

    if filters.location and filters.location.strip():
        conditions.append(Job.location.ilike(f"%{filters.location.strip()}%"))
    if filters.work_mode:
        conditions.append(Job.work_mode == filters.work_mode)
    if filters.job_type:
        conditions.append(Job.job_type == filters.job_type)
    if filters.experience_level:
        conditions.append(Job.experience_level == filters.experience_level)
    if filters.company_id is not None:
        conditions.append(Job.company_id == filters.company_id)
    if filters.is_featured is not None:
        conditions.append(Job.is_featured.is_(filters.is_featured))
    if filters.category and filters.category.strip():
        cat_subq = select(JobCategory.id).where(JobCategory.slug == filters.category.strip())
        conditions.append(Job.category_id.in_(cat_subq))
    if filters.skill and filters.skill.strip():
        skill_subq = (
            select(JobSkill.job_id)
            .join(Skill, Skill.id == JobSkill.skill_id)
            .where(Skill.slug == filters.skill.strip())
        )
        conditions.append(Job.id.in_(skill_subq))

    search_term = filters.q.strip() if filters.q else ""
    ts_query = None
    if search_term:
        ts_query = func.websearch_to_tsquery("english", search_term)
        conditions.append(
            or_(
                Job.search_vector.op("@@")(ts_query),
                Job.title.ilike(f"%{search_term}%"),
                Job.title.op("%")(search_term),
            )
        )

    count_stmt = (
        select(func.count(Job.id)).join(Company, Job.company_id == Company.id).where(*conditions)
    )

    data_stmt = (
        select(Job)
        .join(Company, Job.company_id == Company.id)
        .options(
            selectinload(Job.company).selectinload(Company.logo_file),
            selectinload(Job.category),
        )
        .where(*conditions)
    )

    if filters.sort == "published_at":
        data_stmt = data_stmt.order_by(Job.published_at.asc().nullslast(), Job.created_at.asc())
    elif filters.sort == "-salary_max":
        data_stmt = data_stmt.order_by(Job.salary_max.desc().nullslast(), Job.published_at.desc())
    elif filters.sort == "-relevance" and ts_query is not None:
        rank = func.ts_rank_cd(Job.search_vector, ts_query)
        data_stmt = data_stmt.order_by(rank.desc(), Job.is_featured.desc(), Job.published_at.desc())
    else:
        data_stmt = data_stmt.order_by(
            Job.is_featured.desc(),
            Job.published_at.desc().nullslast(),
            Job.created_at.desc(),
        )

    return count_stmt, data_stmt
