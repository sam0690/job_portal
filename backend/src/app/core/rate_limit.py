import secrets
import time
from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import Depends, Request
from redis.asyncio import Redis

from app.core.exceptions import RateLimitError
from app.core.redis import get_redis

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


def rate_limit(
    scope: str,
    *,
    max_requests: int,
    window_seconds: int,
) -> Callable[..., Awaitable[None]]:
    """Build a Redis-backed sliding-window rate limiter dependency keyed by client IP."""

    async def _enforce_rate_limit(
        request: Request,
        redis: Annotated[Redis, Depends(get_redis)],
    ) -> None:
        client_ip = get_client_ip(request)
        key = f"rl:{scope}:{client_ip}"
        now_ms = int(time.time() * 1000)
        window_ms = window_seconds * 1000
        member = f"{now_ms}:{secrets.token_hex(4)}"

        result = await redis.eval(  # type: ignore[misc]
            _SLIDING_WINDOW_LUA,
            1,
            key,
            str(now_ms),
            str(window_ms),
            str(max_requests),
            member,
        )
        allowed = int(result[0]) == 1
        if not allowed:
            retry_after = max(1, int(result[1]))
            raise RateLimitError(
                "Too many requests. Please try again later.",
                headers={"Retry-After": str(retry_after)},
            )

    return _enforce_rate_limit
