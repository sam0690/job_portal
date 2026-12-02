from typing import cast

from arq import create_pool
from arq.connections import ArqRedis, RedisSettings
from fastapi import Request
from redis.asyncio import Redis


def create_redis_client(redis_url: str) -> Redis:
    """Create an async Redis client with short fail-open timeouts."""
    return cast(
        Redis,
        Redis.from_url(
            redis_url,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=1.0,
            socket_timeout=1.0,
        ),
    )


async def create_arq_pool(redis_url: str) -> ArqRedis:
    """Create an ARQ Redis connection pool for background job enqueueing."""
    return await create_pool(RedisSettings.from_dsn(redis_url))


def get_redis(request: Request) -> Redis:
    """Return the application's shared async Redis client."""
    redis_client: Redis = request.app.state.redis
    return redis_client


def get_arq_pool(request: Request) -> ArqRedis:
    """Return the application's shared ARQ Redis pool."""
    arq_pool: ArqRedis = request.app.state.arq_pool
    return arq_pool
