import secrets
import time
from collections.abc import Awaitable, Callable
from typing import Annotated, Literal

import structlog
from fastapi import Depends, Request
from fastapi.params import Depends as DependsParam
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import Settings, get_settings
from app.core.exceptions import RateLimitError
from app.core.redis import get_redis
from app.core.security import decode_access_token

logger = structlog.get_logger(__name__)

_SLIDING_WINDOW_LUA = """
local key = KEYS[1]
local now_ms = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local max_requests = tonumber(ARGV[3])
local member = ARGV[4]

local cutoff = now_ms - window_ms
redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
local count = redis.call('ZCARD', key)
if count >= max_requests then
    local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
    local retry_ms = window_ms
    if oldest[2] then
        retry_ms = math.max(1000, window_ms - (now_ms - tonumber(oldest[2])))
    end
    return {0, math.ceil(retry_ms / 1000)}
end

redis.call('ZADD', key, now_ms, member)
redis.call('PEXPIRE', key, window_ms)
return {1, 0}
"""


def get_client_ip(request: Request) -> str:
    """Extract client IP address from X-Forwarded-For or connection socket."""
    forwarded_for = request.headers.get("X-Forwarded-For")
    if forwarded_for:
        first_ip = forwarded_for.split(",")[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _resolve_rate_limit_subject(
    request: Request,
    settings: Settings,
    key_by: Literal["ip", "user"],
) -> str:
    """Resolve rate-limit subject identifier by client IP or authenticated user ID."""
    if key_by == "user":
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.removeprefix("Bearer ").strip()
            try:
                payload = decode_access_token(token, settings=settings)
                return f"user:{payload.user_id}"
            except Exception:
                pass
    return f"ip:{get_client_ip(request)}"


def rate_limit(
    scope: str,
    *,
    max_requests: int,
    window_seconds: int,
    key_by: Literal["ip", "user"] = "ip",
) -> Callable[..., Awaitable[None]]:
    """Build a fail-open Redis sliding-window rate limiter dependency."""

    async def _enforce_rate_limit(
        request: Request,
        redis: Annotated[Redis, Depends(get_redis)],
        settings: Annotated[Settings, Depends(get_settings)],
    ) -> None:
        subject = _resolve_rate_limit_subject(request, settings, key_by)
        key = f"rl:{scope}:{subject}"
        now_ms = int(time.time() * 1000)
        window_ms = window_seconds * 1000
        member = f"{now_ms}:{secrets.token_hex(4)}"

        try:
            result = await redis.eval(  # type: ignore[misc]
                _SLIDING_WINDOW_LUA,
                1,
                key,
                str(now_ms),
                str(window_ms),
                str(max_requests),
                member,
            )
        except (RedisError, TimeoutError, OSError) as exc:
            logger.warning("rate_limit_redis_unavailable", scope=scope, error=str(exc))
            return

        allowed = int(result[0]) == 1
        if not allowed:
            retry_after = max(1, int(result[1]))
            raise RateLimitError(
                "Too many requests. Please try again later.",
                headers={"Retry-After": str(retry_after)},
            )

    return _enforce_rate_limit


def stacked_rate_limit(
    scope: str,
    *,
    burst: tuple[int, int],
    sustained: tuple[int, int],
    key_by: Literal["ip", "user"] = "ip",
) -> list[DependsParam]:
    """Return stacked burst + sustained rate_limit dependencies for a route."""
    burst_max, burst_window = burst
    sustained_max, sustained_window = sustained
    return [
        Depends(
            rate_limit(
                f"{scope}:burst",
                max_requests=burst_max,
                window_seconds=burst_window,
                key_by=key_by,
            )
        ),
        Depends(
            rate_limit(
                f"{scope}:sustained",
                max_requests=sustained_max,
                window_seconds=sustained_window,
                key_by=key_by,
            )
        ),
    ]
