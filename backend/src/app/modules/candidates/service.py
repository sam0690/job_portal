from datetime import UTC, datetime
from uuid import UUID

import structlog
from arq.connections import ArqRedis
from sqlalchemy import Subquery, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.core.config import Settings
from app.core.exceptions import (
    BadRequestError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
)
from app.core.pagination import Page, PaginationParams
from app.core.security import verify_password
from app.core.storage import ContentDisposition, StorageService
from app.modules.audit.service import record_audit_event
from app.modules.auth.models import RefreshToken
from app.modules.candidates.models import (
    CandidateEducation,
    CandidateExperience,
    CandidateProfile,
    CandidateSkill,
    ConsentRecord,
    Skill,
)
from app.modules.candidates.schemas import (
    AdminCandidateCVItem,
    AdminCandidateDetail,
    AdminCandidateSummary,
    CandidateProfileResponse,
    CandidateProfileUpdateRequest,
    ConsentRecordResponse,
    ConsentSummaryResponse,
    ConsentUpdateRequest,
    EducationCreateRequest,
    EducationResponse,
    ExperienceCreateRequest,
    ExperienceResponse,
    SkillResponse,
)
from app.modules.documents.models import CandidateCV, FileRecord
from app.modules.documents.schemas import CVDownloadUrlResponse
from app.modules.users.models import User

logger = structlog.get_logger(__name__)


def calculate_profile_completeness(
    *,
    headline: str | None,
    summary: str | None,
    location: str | None,
    years_of_experience: int | None,
    education_count: int,
    experience_count: int,
    skill_count: int,
    has_verified_cv: bool,
) -> int:
    """Compute a deterministic 0-100 candidate profile completeness score."""
    score = 0
    if headline and headline.strip():
        score += 15
    if summary and summary.strip():
        score += 15
    if location and location.strip():
        score += 10
    if years_of_experience is not None:
        score += 10
    if education_count > 0:
        score += 15
    if experience_count > 0:
        score += 15
    if skill_count > 0:
        score += 10
    if has_verified_cv:
        score += 10
    return min(100, score)


async def _has_verified_cv(db: AsyncSession, *, user_id: UUID) -> bool:
    stmt = (
        select(CandidateCV.id)
        .join(FileRecord, CandidateCV.file_id == FileRecord.id)
        .where(
            CandidateCV.candidate_id == user_id,
            CandidateCV.deleted_at.is_(None),
            FileRecord.upload_status == "VERIFIED",
        )
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none() is not None


async def _load_full_profile(db: AsyncSession, *, user_id: UUID) -> CandidateProfile | None:
    stmt = (
        select(CandidateProfile)
        .options(
            selectinload(CandidateProfile.educations),
            selectinload(CandidateProfile.experiences),
            selectinload(CandidateProfile.skills).selectinload(CandidateSkill.skill),
        )
        .where(CandidateProfile.user_id == user_id)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def _ensure_profile(db: AsyncSession, *, user_id: UUID) -> CandidateProfile:
    profile = await _load_full_profile(db, user_id=user_id)
    if profile is not None:
        return profile

    profile = CandidateProfile(user_id=user_id, profile_completeness=0)
    db.add(profile)
    await db.commit()
    loaded = await _load_full_profile(db, user_id=user_id)
    assert loaded is not None
    return loaded


async def _recompute_and_persist_completeness(
    db: AsyncSession,
    profile: CandidateProfile,
) -> int:
    has_cv = await _has_verified_cv(db, user_id=profile.user_id)
    score = calculate_profile_completeness(
        headline=profile.headline,
        summary=profile.summary,
        location=profile.location,
        years_of_experience=profile.years_of_experience,
        education_count=len(profile.educations),
        experience_count=len(profile.experiences),
        skill_count=len(profile.skills),
        has_verified_cv=has_cv,
    )
    profile.profile_completeness = score
    await db.commit()
    return score


async def recompute_profile_completeness_if_exists(db: AsyncSession, *, user_id: UUID) -> None:
    """Recompute profile completeness after CV changes if a profile already exists."""
    profile = await _load_full_profile(db, user_id=user_id)
    if profile is not None:
        await _recompute_and_persist_completeness(db, profile)


def _to_profile_response(profile: CandidateProfile) -> CandidateProfileResponse:
    educations = [
        EducationResponse(
            id=edu.id,
            institution=edu.institution,
            degree=edu.degree,
            field_of_study=edu.field_of_study,
            start_date=edu.start_date,
            end_date=edu.end_date,
            is_current=edu.is_current,
            description=edu.description,
            created_at=edu.created_at,
            updated_at=edu.updated_at,
        )
        for edu in profile.educations
    ]
    experiences = [
        ExperienceResponse(
            id=exp.id,
            company_name=exp.company_name,
            job_title=exp.job_title,
            location=exp.location,
            start_date=exp.start_date,
            end_date=exp.end_date,
            is_current=exp.is_current,
            description=exp.description,
            created_at=exp.created_at,
            updated_at=exp.updated_at,
        )
        for exp in profile.experiences
    ]
    skills = sorted(
        [
            SkillResponse(id=cs.skill.id, name=cs.skill.name, slug=cs.skill.slug)
            for cs in profile.skills
        ],
        key=lambda s: s.name.lower(),
    )
    return CandidateProfileResponse(
        user_id=profile.user_id,
        headline=profile.headline,
        summary=profile.summary,
        location=profile.location,
        years_of_experience=profile.years_of_experience,
        expected_salary_min=profile.expected_salary_min,
        expected_salary_max=profile.expected_salary_max,
        preferred_job_type=profile.preferred_job_type,
        linkedin_url=profile.linkedin_url,
        portfolio_url=profile.portfolio_url,
        is_open_to_work=profile.is_open_to_work,
        profile_completeness=profile.profile_completeness,
        educations=educations,
        experiences=experiences,
        skills=skills,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


async def get_my_profile(db: AsyncSession, *, user_id: UUID) -> CandidateProfileResponse:
    """Return the candidate's profile, creating an empty one if needed."""
    profile = await _ensure_profile(db, user_id=user_id)
    return _to_profile_response(profile)


async def update_my_profile(
    db: AsyncSession,
    *,
    user_id: UUID,
    payload: CandidateProfileUpdateRequest,
) -> CandidateProfileResponse:
    """Update structured candidate profile fields and recompute completeness."""
    profile = await _ensure_profile(db, user_id=user_id)
    profile.headline = payload.headline.strip() if payload.headline else None
    profile.summary = payload.summary.strip() if payload.summary else None
    profile.location = payload.location.strip() if payload.location else None
    profile.years_of_experience = payload.years_of_experience
    profile.expected_salary_min = payload.expected_salary_min
    profile.expected_salary_max = payload.expected_salary_max
    profile.preferred_job_type = payload.preferred_job_type
    profile.linkedin_url = payload.linkedin_url
    profile.portfolio_url = payload.portfolio_url
    profile.is_open_to_work = payload.is_open_to_work

    await _recompute_and_persist_completeness(db, profile)
    refreshed = await _load_full_profile(db, user_id=user_id)
    assert refreshed is not None
    return _to_profile_response(refreshed)


async def add_education(
    db: AsyncSession,
    *,
    user_id: UUID,
    payload: EducationCreateRequest,
) -> EducationResponse:
    """Add an education entry to the candidate profile."""
    await _ensure_profile(db, user_id=user_id)
    edu = CandidateEducation(
        candidate_id=user_id,
        institution=payload.institution.strip(),
        degree=payload.degree.strip(),
        field_of_study=payload.field_of_study.strip() if payload.field_of_study else None,
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_current=payload.is_current,
        description=payload.description.strip() if payload.description else None,
    )
    db.add(edu)
    await db.commit()
    await db.refresh(edu)

    await recompute_profile_completeness_if_exists(db, user_id=user_id)
    return EducationResponse(
        id=edu.id,
        institution=edu.institution,
        degree=edu.degree,
        field_of_study=edu.field_of_study,
        start_date=edu.start_date,
        end_date=edu.end_date,
        is_current=edu.is_current,
        description=edu.description,
        created_at=edu.created_at,
        updated_at=edu.updated_at,
    )


async def update_education(
    db: AsyncSession,
    *,
    user_id: UUID,
    education_id: UUID,
    payload: EducationCreateRequest,
) -> EducationResponse:
    """Update an owned education entry."""
    stmt = select(CandidateEducation).where(
        CandidateEducation.id == education_id,
        CandidateEducation.candidate_id == user_id,
    )
    edu = (await db.execute(stmt)).scalar_one_or_none()
    if edu is None:
        raise NotFoundError("Education entry not found", code="EDUCATION_NOT_FOUND")

    edu.institution = payload.institution.strip()
    edu.degree = payload.degree.strip()
    edu.field_of_study = payload.field_of_study.strip() if payload.field_of_study else None
    edu.start_date = payload.start_date
    edu.end_date = payload.end_date
    edu.is_current = payload.is_current
    edu.description = payload.description.strip() if payload.description else None
    await db.commit()
    await db.refresh(edu)

    return EducationResponse(
        id=edu.id,
        institution=edu.institution,
        degree=edu.degree,
        field_of_study=edu.field_of_study,
        start_date=edu.start_date,
        end_date=edu.end_date,
        is_current=edu.is_current,
        description=edu.description,
        created_at=edu.created_at,
        updated_at=edu.updated_at,
    )


async def delete_education(
    db: AsyncSession,
    *,
    user_id: UUID,
    education_id: UUID,
) -> None:
    """Delete an owned education entry."""
    stmt = select(CandidateEducation).where(
        CandidateEducation.id == education_id,
        CandidateEducation.candidate_id == user_id,
    )
    edu = (await db.execute(stmt)).scalar_one_or_none()
    if edu is None:
        raise NotFoundError("Education entry not found", code="EDUCATION_NOT_FOUND")
    await db.delete(edu)
    await db.commit()
    await recompute_profile_completeness_if_exists(db, user_id=user_id)


async def add_experience(
    db: AsyncSession,
    *,
    user_id: UUID,
    payload: ExperienceCreateRequest,
) -> ExperienceResponse:
    """Add a work experience entry to the candidate profile."""
    await _ensure_profile(db, user_id=user_id)
    exp = CandidateExperience(
        candidate_id=user_id,
        company_name=payload.company_name.strip(),
        job_title=payload.job_title.strip(),
        location=payload.location.strip() if payload.location else None,
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_current=payload.is_current,
        description=payload.description.strip() if payload.description else None,
    )
    db.add(exp)
    await db.commit()
    await db.refresh(exp)

    await recompute_profile_completeness_if_exists(db, user_id=user_id)
    return ExperienceResponse(
        id=exp.id,
        company_name=exp.company_name,
        job_title=exp.job_title,
        location=exp.location,
        start_date=exp.start_date,
        end_date=exp.end_date,
        is_current=exp.is_current,
        description=exp.description,
        created_at=exp.created_at,
        updated_at=exp.updated_at,
    )


async def update_experience(
    db: AsyncSession,
    *,
    user_id: UUID,
    experience_id: UUID,
    payload: ExperienceCreateRequest,
) -> ExperienceResponse:
    """Update an owned work experience entry."""
    stmt = select(CandidateExperience).where(
        CandidateExperience.id == experience_id,
        CandidateExperience.candidate_id == user_id,
    )
    exp = (await db.execute(stmt)).scalar_one_or_none()
    if exp is None:
        raise NotFoundError("Experience entry not found", code="EXPERIENCE_NOT_FOUND")

    exp.company_name = payload.company_name.strip()
    exp.job_title = payload.job_title.strip()
    exp.location = payload.location.strip() if payload.location else None
    exp.start_date = payload.start_date
    exp.end_date = payload.end_date
    exp.is_current = payload.is_current
    exp.description = payload.description.strip() if payload.description else None
    await db.commit()
    await db.refresh(exp)

    return ExperienceResponse(
        id=exp.id,
        company_name=exp.company_name,
        job_title=exp.job_title,
        location=exp.location,
        start_date=exp.start_date,
        end_date=exp.end_date,
        is_current=exp.is_current,
        description=exp.description,
        created_at=exp.created_at,
        updated_at=exp.updated_at,
    )


async def delete_experience(
    db: AsyncSession,
    *,
    user_id: UUID,
    experience_id: UUID,
) -> None:
    """Delete an owned work experience entry."""
    stmt = select(CandidateExperience).where(
        CandidateExperience.id == experience_id,
        CandidateExperience.candidate_id == user_id,
    )
    exp = (await db.execute(stmt)).scalar_one_or_none()
    if exp is None:
        raise NotFoundError("Experience entry not found", code="EXPERIENCE_NOT_FOUND")
    await db.delete(exp)
    await db.commit()
    await recompute_profile_completeness_if_exists(db, user_id=user_id)


async def replace_candidate_skills(
    db: AsyncSession,
    *,
    user_id: UUID,
    skill_ids: list[UUID],
) -> list[SkillResponse]:
    """Replace candidate's skill associations with a validated set of canonical skill IDs."""
    await _ensure_profile(db, user_id=user_id)
    unique_ids = list(dict.fromkeys(skill_ids))

    skills: list[Skill] = []
    if unique_ids:
        skills_stmt = select(Skill).where(Skill.id.in_(unique_ids))
        skills = list((await db.execute(skills_stmt)).scalars().all())
        if len(skills) != len(unique_ids):
            raise BadRequestError("One or more skill IDs are invalid", code="INVALID_SKILL_IDS")

    await db.execute(delete(CandidateSkill).where(CandidateSkill.candidate_id == user_id))
    for skill in skills:
        db.add(CandidateSkill(candidate_id=user_id, skill_id=skill.id))
    await db.commit()

    await recompute_profile_completeness_if_exists(db, user_id=user_id)
    return sorted(
        [SkillResponse(id=s.id, name=s.name, slug=s.slug) for s in skills],
        key=lambda s: s.name.lower(),
    )


async def list_skills(db: AsyncSession, *, query: str | None = None) -> list[SkillResponse]:
    """List canonical skills, optionally filtered by substring match."""
    stmt = select(Skill).order_by(func.lower(Skill.name).asc())
    if query and query.strip():
        pattern = f"%{query.strip()}%"
        stmt = stmt.where(Skill.name.ilike(pattern))
    rows = (await db.execute(stmt.limit(100))).scalars().all()
    return [SkillResponse(id=s.id, name=s.name, slug=s.slug) for s in rows]


async def get_consents_summary(db: AsyncSession, *, user_id: UUID) -> ConsentSummaryResponse:
    """Return latest consent flags and append-only consent history for a user."""
    stmt = (
        select(ConsentRecord)
        .where(ConsentRecord.user_id == user_id)
        .order_by(ConsentRecord.created_at.desc(), ConsentRecord.id.desc())
    )
    records = (await db.execute(stmt)).scalars().all()
    history = [
        ConsentRecordResponse(
            id=r.id,
            consent_type=r.consent_type,
            policy_version=r.policy_version,
            granted=r.granted,
            created_at=r.created_at,
        )
        for r in records
    ]

    latest: dict[str, ConsentRecordResponse | None] = {
        "RECRUITMENT_OUTREACH": None,
        "PRIVACY_POLICY": None,
        "TERMS_OF_SERVICE": None,
    }
    for item in history:
        if item.consent_type in latest and latest[item.consent_type] is None:
            latest[item.consent_type] = item

    return ConsentSummaryResponse(
        recruitment_outreach=bool(
            latest["RECRUITMENT_OUTREACH"] and latest["RECRUITMENT_OUTREACH"].granted
        ),
        privacy_policy=bool(latest["PRIVACY_POLICY"] and latest["PRIVACY_POLICY"].granted),
        terms_of_service=bool(latest["TERMS_OF_SERVICE"] and latest["TERMS_OF_SERVICE"].granted),
        latest=latest,
        history=history,
    )


async def record_consent(
    db: AsyncSession,
    *,
    user_id: UUID,
    payload: ConsentUpdateRequest,
    settings: Settings,
    ip_address: str | None,
    user_agent: str | None,
) -> ConsentSummaryResponse:
    """Append a versioned consent decision and return the updated summary."""
    default_version = (
        settings.RECRUITMENT_CONSENT_VERSION
        if payload.consent_type == "RECRUITMENT_OUTREACH"
        else settings.PRIVACY_POLICY_VERSION
    )
    entry = ConsentRecord(
        user_id=user_id,
        consent_type=payload.consent_type,
        policy_version=(payload.policy_version or default_version).strip(),
        granted=payload.granted,
        ip_address=ip_address,
        user_agent=user_agent[:500] if user_agent else None,
    )
    db.add(entry)
    await db.flush()

    await record_audit_event(
        db,
        actor_id=user_id,
        action="candidate.consent_updated",
        resource_type="consent_record",
        resource_id=str(entry.id),
        metadata={
            "consent_type": entry.consent_type,
            "policy_version": entry.policy_version,
            "granted": entry.granted,
        },
        ip_address=ip_address,
    )
    await db.commit()
    return await get_consents_summary(db, user_id=user_id)


async def delete_candidate_account(
    db: AsyncSession,
    *,
    user: User,
    password: str,
    ip_address: str | None,
    arq_pool: ArqRedis | None,
) -> None:
    """Anonymize user identity, revoke sessions, delete profile, and enqueue B2 CV deletion."""
    if not verify_password(password, user.password_hash):
        raise UnauthorizedError("Invalid password confirmation", code="INVALID_PASSWORD")

    now = datetime.now(UTC)

    # Collect active CVs to soft-delete and enqueue B2 deletion
    cv_stmt = (
        select(CandidateCV, FileRecord)
        .join(FileRecord, CandidateCV.file_id == FileRecord.id)
        .where(CandidateCV.candidate_id == user.id, CandidateCV.deleted_at.is_(None))
    )
    cv_rows = (await db.execute(cv_stmt)).all()
    b2_targets: list[tuple[str, str]] = []
    for cv, file_rec in cv_rows:
        cv.deleted_at = now
        cv.is_default = False
        file_rec.upload_status = "DELETED"
        file_rec.deleted_at = now
        b2_targets.append((file_rec.bucket_type, file_rec.storage_key))

    # Delete candidate profile (cascades educations, experiences, skills)
    await db.execute(delete(CandidateProfile).where(CandidateProfile.user_id == user.id))

    # Revoke all active refresh tokens
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )

    # Anonymize user record while retaining FK integrity for financial/audit records
    user.email = f"deleted-{user.id}@anonymized.local"
    user.full_name = "Deleted User"
    user.phone = None
    user.is_active = False
    user.deleted_at = now

    await record_audit_event(
        db,
        actor_id=user.id,
        action="user.account_deleted",
        resource_type="user",
        resource_id=str(user.id),
        metadata={"deleted_cv_count": len(b2_targets)},
        ip_address=ip_address,
    )
    await db.commit()

    if arq_pool is not None:
        for bucket_type, storage_key in b2_targets:
            try:
                await arq_pool.enqueue_job(
                    "delete_b2_object",
                    bucket_type=bucket_type,
                    storage_key=storage_key,
                )
            except Exception as exc:  # pragma: no cover - defensive logging
                logger.warning("enqueue_delete_b2_object_failed", error=str(exc), key=storage_key)


def _latest_outreach_consent_subquery() -> Subquery:
    return (
        select(
            ConsentRecord.user_id.label("user_id"),
            ConsentRecord.granted.label("granted"),
            ConsentRecord.created_at.label("consent_granted_at"),
        )
        .where(ConsentRecord.consent_type == "RECRUITMENT_OUTREACH")
        .distinct(ConsentRecord.user_id)
        .order_by(
            ConsentRecord.user_id,
            ConsentRecord.created_at.desc(),
            ConsentRecord.id.desc(),
        )
        .subquery()
    )


async def list_consented_candidates(
    db: AsyncSession,
    *,
    params: PaginationParams,
    q: str | None = None,
    skill: str | None = None,
    is_open_to_work: bool | None = None,
    min_years_exp: int | None = None,
) -> Page[AdminCandidateSummary]:
    """List candidates with active RECRUITMENT_OUTREACH consent for the admin talent pool."""
    consent_subq = _latest_outreach_consent_subquery()

    base_stmt = (
        select(User, CandidateProfile, consent_subq.c.consent_granted_at)
        .join(consent_subq, consent_subq.c.user_id == User.id)
        .outerjoin(CandidateProfile, CandidateProfile.user_id == User.id)
        .where(
            consent_subq.c.granted.is_(True),
            User.deleted_at.is_(None),
            User.is_active.is_(True),
            User.role == "USER",
        )
    )
    count_stmt = (
        select(func.count(User.id))
        .select_from(User)
        .join(consent_subq, consent_subq.c.user_id == User.id)
        .outerjoin(CandidateProfile, CandidateProfile.user_id == User.id)
        .where(
            consent_subq.c.granted.is_(True),
            User.deleted_at.is_(None),
            User.is_active.is_(True),
            User.role == "USER",
        )
    )

    conditions = []
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        conditions.append(
            or_(
                User.full_name.ilike(pattern),
                User.email.ilike(pattern),
                CandidateProfile.headline.ilike(pattern),
                CandidateProfile.location.ilike(pattern),
            )
        )
    if is_open_to_work is not None:
        conditions.append(CandidateProfile.is_open_to_work.is_(is_open_to_work))
    if min_years_exp is not None:
        conditions.append(CandidateProfile.years_of_experience >= min_years_exp)
    if skill and skill.strip():
        skill_term = skill.strip().lower()
        skill_exists = (
            select(CandidateSkill.candidate_id)
            .join(Skill, Skill.id == CandidateSkill.skill_id)
            .where(
                CandidateSkill.candidate_id == User.id,
                or_(
                    func.lower(Skill.slug) == skill_term,
                    func.lower(Skill.name) == skill_term,
                ),
            )
            .exists()
        )
        conditions.append(skill_exists)

    for cond in conditions:
        base_stmt = base_stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int((await db.execute(count_stmt)).scalar_one())
    rows = (
        await db.execute(
            base_stmt.order_by(consent_subq.c.consent_granted_at.desc(), User.id.desc())
            .offset(params.offset)
            .limit(params.page_size)
        )
    ).all()

    user_ids = [row[0].id for row in rows]
    skills_by_user: dict[UUID, list[SkillResponse]] = {uid: [] for uid in user_ids}
    default_cv_by_user: dict[UUID, UUID | None] = {uid: None for uid in user_ids}

    if user_ids:
        skill_rows = (
            await db.execute(
                select(CandidateSkill.candidate_id, Skill)
                .join(Skill, Skill.id == CandidateSkill.skill_id)
                .where(CandidateSkill.candidate_id.in_(user_ids))
                .order_by(Skill.name.asc())
            )
        ).all()
        for cid, skill_obj in skill_rows:
            skills_by_user[cid].append(
                SkillResponse(id=skill_obj.id, name=skill_obj.name, slug=skill_obj.slug)
            )

        cv_rows = (
            (
                await db.execute(
                    select(CandidateCV)
                    .join(FileRecord, FileRecord.id == CandidateCV.file_id)
                    .where(
                        CandidateCV.candidate_id.in_(user_ids),
                        CandidateCV.deleted_at.is_(None),
                        FileRecord.upload_status == "VERIFIED",
                    )
                    .order_by(CandidateCV.is_default.desc(), CandidateCV.created_at.desc())
                )
            )
            .scalars()
            .all()
        )
        for cv in cv_rows:
            if default_cv_by_user[cv.candidate_id] is None:
                default_cv_by_user[cv.candidate_id] = cv.id

    items = [
        AdminCandidateSummary(
            user_id=user.id,
            full_name=user.full_name,
            email=user.email,
            headline=profile.headline if profile else None,
            location=profile.location if profile else None,
            years_of_experience=profile.years_of_experience if profile else None,
            preferred_job_type=profile.preferred_job_type if profile else None,
            is_open_to_work=profile.is_open_to_work if profile else True,
            profile_completeness=profile.profile_completeness if profile else 0,
            skills=skills_by_user.get(user.id, []),
            default_cv_id=default_cv_by_user.get(user.id),
            consent_granted_at=granted_at,
        )
        for user, profile, granted_at in rows
    ]
    return Page.build(items, total_items=total, params=params)


async def _ensure_consented_candidate(
    db: AsyncSession,
    *,
    candidate_id: UUID,
) -> tuple[User, datetime]:
    user = (
        await db.execute(
            select(User).where(
                User.id == candidate_id,
                User.deleted_at.is_(None),
                User.is_active.is_(True),
            )
        )
    ).scalar_one_or_none()
    if user is None:
        raise NotFoundError("Candidate not found", code="CANDIDATE_NOT_FOUND")

    latest_consent = (
        await db.execute(
            select(ConsentRecord)
            .where(
                ConsentRecord.user_id == candidate_id,
                ConsentRecord.consent_type == "RECRUITMENT_OUTREACH",
            )
            .order_by(ConsentRecord.created_at.desc(), ConsentRecord.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()

    if latest_consent is None or not latest_consent.granted:
        raise ForbiddenError(
            "Candidate has not granted recruitment outreach consent",
            code="CONSENT_NOT_GRANTED",
        )
    return user, latest_consent.created_at


async def get_consented_candidate_detail(
    db: AsyncSession,
    *,
    candidate_id: UUID,
) -> AdminCandidateDetail:
    """Return full profile and verified CVs for a candidate with active outreach consent."""
    user, granted_at = await _ensure_consented_candidate(db, candidate_id=candidate_id)
    profile = (
        await db.execute(
            select(CandidateProfile)
            .options(
                selectinload(CandidateProfile.educations),
                selectinload(CandidateProfile.experiences),
                selectinload(CandidateProfile.skills).joinedload(CandidateSkill.skill),
            )
            .where(CandidateProfile.user_id == candidate_id)
        )
    ).scalar_one_or_none()

    cvs = (
        (
            await db.execute(
                select(CandidateCV)
                .options(joinedload(CandidateCV.file))
                .join(FileRecord, FileRecord.id == CandidateCV.file_id)
                .where(
                    CandidateCV.candidate_id == candidate_id,
                    CandidateCV.deleted_at.is_(None),
                    FileRecord.upload_status == "VERIFIED",
                )
                .order_by(CandidateCV.is_default.desc(), CandidateCV.created_at.desc())
            )
        )
        .scalars()
        .all()
    )

    skills = (
        [
            SkillResponse(id=cs.skill.id, name=cs.skill.name, slug=cs.skill.slug)
            for cs in profile.skills
        ]
        if profile is not None
        else []
    )
    educations = (
        [
            EducationResponse(
                id=e.id,
                institution=e.institution,
                degree=e.degree,
                field_of_study=e.field_of_study,
                start_date=e.start_date,
                end_date=e.end_date,
                is_current=e.is_current,
                description=e.description,
                created_at=e.created_at,
                updated_at=e.updated_at,
            )
            for e in profile.educations
        ]
        if profile is not None
        else []
    )
    experiences = (
        [
            ExperienceResponse(
                id=exp.id,
                company_name=exp.company_name,
                job_title=exp.job_title,
                location=exp.location,
                start_date=exp.start_date,
                end_date=exp.end_date,
                is_current=exp.is_current,
                description=exp.description,
                created_at=exp.created_at,
                updated_at=exp.updated_at,
            )
            for exp in profile.experiences
        ]
        if profile is not None
        else []
    )
    cv_items = [
        AdminCandidateCVItem(
            id=cv.id,
            title=cv.title,
            version_number=cv.version_number,
            is_default=cv.is_default,
            original_filename=cv.file.original_filename,
            size_bytes=cv.file.size_bytes,
            created_at=cv.created_at,
        )
        for cv in cvs
    ]

    return AdminCandidateDetail(
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        headline=profile.headline if profile else None,
        location=profile.location if profile else None,
        years_of_experience=profile.years_of_experience if profile else None,
        preferred_job_type=profile.preferred_job_type if profile else None,
        is_open_to_work=profile.is_open_to_work if profile else True,
        profile_completeness=profile.profile_completeness if profile else 0,
        skills=skills,
        default_cv_id=cv_items[0].id if cv_items else None,
        consent_granted_at=granted_at,
        summary=profile.summary if profile else None,
        expected_salary_min=profile.expected_salary_min if profile else None,
        expected_salary_max=profile.expected_salary_max if profile else None,
        linkedin_url=profile.linkedin_url if profile else None,
        portfolio_url=profile.portfolio_url if profile else None,
        educations=educations,
        experiences=experiences,
        cvs=cv_items,
    )


async def get_consented_candidate_cv_download_url(
    db: AsyncSession,
    *,
    admin_user: User,
    candidate_id: UUID,
    cv_id: UUID,
    storage: StorageService,
    settings: Settings,
    ip_address: str | None,
    disposition: ContentDisposition = "attachment",
) -> CVDownloadUrlResponse:
    """Issue an audited presigned GET URL for a consented candidate's active CV."""
    await _ensure_consented_candidate(db, candidate_id=candidate_id)

    cv = (
        await db.execute(
            select(CandidateCV)
            .options(joinedload(CandidateCV.file))
            .where(
                CandidateCV.id == cv_id,
                CandidateCV.candidate_id == candidate_id,
                CandidateCV.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if cv is None:
        raise NotFoundError("CV not found", code="CV_NOT_FOUND")
    if cv.file.upload_status != "VERIFIED":
        raise BadRequestError("CV file is not verified", code="CV_NOT_VERIFIED")

    audit_action = (
        "candidate_cv.admin_previewed"
        if disposition == "inline"
        else "candidate_cv.admin_downloaded"
    )
    await record_audit_event(
        db,
        actor_id=admin_user.id,
        action=audit_action,
        resource_type="candidate_cv",
        resource_id=str(cv.id),
        metadata={
            "candidate_id": str(candidate_id),
            "source": "talent_pool",
            "disposition": disposition,
        },
        ip_address=ip_address,
    )
    await db.commit()

    url = await storage.create_presigned_get_url(
        bucket_type="PRIVATE",
        storage_key=cv.file.storage_key,
        filename=cv.file.original_filename,
        content_type=cv.file.content_type,
        disposition=disposition,
    )
    return CVDownloadUrlResponse(
        download_url=url,
        expires_in=settings.B2_PRESIGNED_GET_EXPIRE_SECONDS,
        filename=cv.file.original_filename,
    )
