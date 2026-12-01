from typing import Annotated
from uuid import UUID

from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import get_db
from app.core.rate_limit import get_client_ip
from app.core.redis import get_arq_pool
from app.modules.auth.dependencies import AuthenticatedUser, get_app_settings, require_user
from app.modules.candidates.schemas import (
    AccountDeleteRequest,
    CandidateProfileResponse,
    CandidateProfileUpdateRequest,
    CandidateSkillsUpdateRequest,
    ConsentSummaryResponse,
    ConsentUpdateRequest,
    EducationCreateRequest,
    EducationResponse,
    ExperienceCreateRequest,
    ExperienceResponse,
    SkillResponse,
)
from app.modules.candidates.service import (
    add_education,
    add_experience,
    delete_candidate_account,
    delete_education,
    delete_experience,
    get_consents_summary,
    get_my_profile,
    list_skills,
    record_consent,
    replace_candidate_skills,
    update_education,
    update_experience,
    update_my_profile,
)

router = APIRouter(tags=["candidates"])


@router.get("/skills", response_model=list[SkillResponse])
async def search_skills(
    db: Annotated[AsyncSession, Depends(get_db)],
    q: str | None = Query(default=None, max_length=100),
) -> list[SkillResponse]:
    """List or search canonical platform skills."""
    return await list_skills(db, query=q)


@router.get("/candidates/me/profile", response_model=CandidateProfileResponse)
async def get_profile(
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CandidateProfileResponse:
    """Return the authenticated candidate's structured profile."""
    return await get_my_profile(db, user_id=current.user.id)


@router.put("/candidates/me/profile", response_model=CandidateProfileResponse)
async def put_profile(
    payload: CandidateProfileUpdateRequest,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CandidateProfileResponse:
    """Update the authenticated candidate's structured profile."""
    return await update_my_profile(db, user_id=current.user.id, payload=payload)


@router.post(
    "/candidates/me/educations",
    response_model=EducationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_education(
    payload: EducationCreateRequest,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> EducationResponse:
    """Add an education entry to the candidate's profile."""
    return await add_education(db, user_id=current.user.id, payload=payload)


@router.patch("/candidates/me/educations/{education_id}", response_model=EducationResponse)
async def patch_education(
    education_id: UUID,
    payload: EducationCreateRequest,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> EducationResponse:
    """Update an owned education entry."""
    return await update_education(
        db,
        user_id=current.user.id,
        education_id=education_id,
        payload=payload,
    )


@router.delete(
    "/candidates/me/educations/{education_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_education(
    education_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Delete an owned education entry."""
    await delete_education(db, user_id=current.user.id, education_id=education_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/candidates/me/experiences",
    response_model=ExperienceResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_experience(
    payload: ExperienceCreateRequest,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ExperienceResponse:
    """Add a work experience entry to the candidate's profile."""
    return await add_experience(db, user_id=current.user.id, payload=payload)


@router.patch("/candidates/me/experiences/{experience_id}", response_model=ExperienceResponse)
async def patch_experience(
    experience_id: UUID,
    payload: ExperienceCreateRequest,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ExperienceResponse:
    """Update an owned work experience entry."""
    return await update_experience(
        db,
        user_id=current.user.id,
        experience_id=experience_id,
        payload=payload,
    )


@router.delete(
    "/candidates/me/experiences/{experience_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_experience(
    experience_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Delete an owned work experience entry."""
    await delete_experience(db, user_id=current.user.id, experience_id=experience_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/candidates/me/skills", response_model=list[SkillResponse])
async def put_skills(
    payload: CandidateSkillsUpdateRequest,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[SkillResponse]:
    """Replace the candidate's skill associations."""
    return await replace_candidate_skills(db, user_id=current.user.id, skill_ids=payload.skill_ids)


@router.get("/candidates/me/consents", response_model=ConsentSummaryResponse)
async def get_my_consents(
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ConsentSummaryResponse:
    """Return latest consent states and append-only consent history."""
    return await get_consents_summary(db, user_id=current.user.id)


@router.post("/candidates/me/consents", response_model=ConsentSummaryResponse)
async def post_my_consent(
    payload: ConsentUpdateRequest,
    request: Request,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> ConsentSummaryResponse:
    """Record a new versioned consent decision."""
    return await record_consent(
        db,
        user_id=current.user.id,
        payload=payload,
        settings=settings,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("User-Agent"),
    )


@router.delete("/candidates/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_my_account(
    payload: AccountDeleteRequest,
    request: Request,
    current: Annotated[AuthenticatedUser, Depends(require_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_app_settings)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
) -> Response:
    """Anonymize account, delete profile/CVs, revoke sessions, and clear refresh cookie."""
    await delete_candidate_account(
        db,
        user=current.user,
        password=payload.password,
        ip_address=get_client_ip(request),
        arq_pool=arq_pool,
    )
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path=f"{settings.API_V1_PREFIX}/auth",
        httponly=True,
        secure=settings.is_cookie_secure,
        samesite="lax",
    )
    return response
