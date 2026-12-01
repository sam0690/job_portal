from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.modules.analytics.schemas import AdminAnalyticsSummaryResponse
from app.modules.analytics.service import get_admin_analytics_summary
from app.modules.auth.dependencies import require_admin
from app.modules.users.models import User

router = APIRouter(prefix="/admin/analytics", tags=["Admin Analytics"])


@router.get(
    "/summary",
    response_model=AdminAnalyticsSummaryResponse,
    summary="Admin dashboard analytics summary",
)
async def admin_analytics_summary(
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminAnalyticsSummaryResponse:
    """Return aggregated platform KPIs for the internal admin console."""
    return await get_admin_analytics_summary(db)
