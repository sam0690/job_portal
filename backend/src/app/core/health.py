import asyncio
from typing import Annotated, Literal

import structlog
from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.redis import get_redis

logger = structlog.get_logger(__name__)

router = APIRouter(prefix="/health", tags=["Health"])


class LivenessResponse(BaseModel):
    status: Literal["ok"]


class ReadinessChecks(BaseModel):
    database: Literal["ok", "error"]
    redis: Literal["ok", "error"]


class ReadinessResponse(BaseModel):
    status: Literal["ready", "degraded"]
    checks: ReadinessChecks


@router.get(
    "/live",
    response_model=LivenessResponse,
    status_code=status.HTTP_200_OK,
    summary="Liveness probe",
)
async def health_live() -> LivenessResponse:
    """Confirm the API process is running."""
    return LivenessResponse(status="ok")


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    summary="Readiness probe",
    responses={
        status.HTTP_503_SERVICE_UNAVAILABLE: {
            "model": ReadinessResponse,
            "description": "One or more backing dependencies are unavailable",
        }
    },
)
async def health_ready(
    db: Annotated[AsyncSession, Depends(get_db)],
    redis: Annotated[Redis, Depends(get_redis)],
) -> JSONResponse:
    """Verify PostgreSQL and Redis connectivity."""
    db_status: Literal["ok", "error"] = "ok"
    redis_status: Literal["ok", "error"] = "ok"

    try:
        await asyncio.wait_for(db.execute(text("SELECT 1")), timeout=2.0)
    except Exception as exc:
        db_status = "error"
        logger.warning("health_check_database_failed", error=str(exc))

    try:
        pong = await asyncio.wait_for(redis.ping(), timeout=2.0)
        if not pong:
            redis_status = "error"
    except Exception as exc:
        redis_status = "error"
        logger.warning("health_check_redis_failed", error=str(exc))

    is_ready = db_status == "ok" and redis_status == "ok"
    payload = ReadinessResponse(
        status="ready" if is_ready else "degraded",
        checks=ReadinessChecks(database=db_status, redis=redis_status),
    )
    return JSONResponse(
        status_code=status.HTTP_200_OK if is_ready else status.HTTP_503_SERVICE_UNAVAILABLE,
        content=payload.model_dump(),
    )
