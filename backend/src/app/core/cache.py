import hashlib
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

import structlog
from fastapi import Request, Response
from redis.asyncio import Redis
from redis.exceptions import RedisError

logger = structlog.get_logger(__name__)


@dataclass(frozen=True, slots=True)
class PublicCacheRule:
    """Declarative cache rule for public read-only JSON endpoints."""

    pattern: re.Pattern[str]
    group: str
    ttl_seconds: int


PUBLIC_CACHE_RULES: tuple[PublicCacheRule, ...] = (
    PublicCacheRule(
        pattern=re.compile(r"^/api/v1/job-categories/?$"),
        group="job-categories",
        ttl_seconds=300,
    ),
    PublicCacheRule(
        pattern=re.compile(r"^/api/v1/jobs/?$"),
        group="jobs",
        ttl_seconds=60,
    ),
    PublicCacheRule(
        pattern=re.compile(r"^/api/v1/jobs/[^/]+/?$"),
        group="jobs",
        ttl_seconds=120,
    ),
    PublicCacheRule(
        pattern=re.compile(r"^/api/v1/courses/?$"),
        group="courses",
        ttl_seconds=120,
    ),
    PublicCacheRule(
        pattern=re.compile(r"^/api/v1/courses/[^/]+/?$"),
        group="courses",
        ttl_seconds=120,
    ),
)


def match_public_cache_rule(request: Request) -> PublicCacheRule | None:
    """Return matching cache rule for unauthenticated GET requests, else None."""
    if request.method != "GET":
        return None
    if request.headers.get("Authorization"):
        return None
    path = request.url.path
    for rule in PUBLIC_CACHE_RULES:
        if rule.pattern.match(path):
            return rule
    return None


def build_cache_key(group: str, request: Request) -> str:
    """Build a deterministic cache:{group}:{hash} key from path and sorted query."""
    sorted_query = "&".join(f"{k}={v}" for k, v in sorted(request.query_params.multi_items()))
    raw = f"{request.url.path}?{sorted_query}"
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]
    return f"cache:{group}:{digest}"


async def evict_cache_group(redis: Redis | None, group: str) -> int:
    """Explicitly invalidate all cached responses belonging to a cache group (fail-open)."""
    if redis is None:
        return 0
    group_key = f"cache:group:{group}"
    try:
        members = await redis.smembers(group_key)  # type: ignore[misc]
        keys_to_delete = list(members) + [group_key]
        deleted = await redis.delete(*keys_to_delete)
        return int(deleted)
    except (RedisError, TimeoutError, OSError) as exc:
        logger.warning("cache_evict_failed", group=group, error=str(exc))
        return 0


async def _evict_on_admin_mutation(request: Request, response: Response) -> None:
    """Invalidate public cache groups when an admin mutation succeeds."""
    if request.method not in {"POST", "PATCH", "PUT", "DELETE"} or response.status_code >= 400:
        return
    redis: Redis | None = getattr(request.app.state, "redis", None)
    path = request.url.path
    if path.startswith("/api/v1/admin/jobs"):
        await evict_cache_group(redis, "jobs")
    elif path.startswith("/api/v1/admin/courses"):
        await evict_cache_group(redis, "courses")


async def public_cache_middleware(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    """Serve and populate short-TTL Redis cache for public read-only endpoints (fail-open)."""
    rule = match_public_cache_rule(request)
    if rule is None:
        response = await call_next(request)
        await _evict_on_admin_mutation(request, response)
        if request.method == "GET" and request.headers.get("Authorization"):
            response.headers.setdefault("X-Redis-Cache", "BYPASS")
        return response

    redis: Redis | None = getattr(request.app.state, "redis", None)
    if redis is None:
        response = await call_next(request)
        response.headers["X-Redis-Cache"] = "BYPASS"
        return response

    cache_key = build_cache_key(rule.group, request)
    try:
        cached_payload = await redis.get(cache_key)
    except (RedisError, TimeoutError, OSError) as exc:
        logger.warning("cache_read_failed", key=cache_key, error=str(exc))
        cached_payload = None

    if cached_payload is not None:
        return Response(
            content=cached_payload,
            status_code=200,
            media_type="application/json",
            headers={
                "X-Redis-Cache": "HIT",
                "Cache-Control": f"public, max-age={rule.ttl_seconds}",
            },
        )

    response = await call_next(request)
    if response.status_code == 200 and response.headers.get("content-type", "").startswith(
        "application/json"
    ):
        body_chunks: list[bytes] = []
        body_iter = getattr(response, "body_iterator", None)
        if body_iter is not None:
            async for chunk in body_iter:
                if isinstance(chunk, bytes):
                    body_chunks.append(chunk)
                elif isinstance(chunk, memoryview):
                    body_chunks.append(bytes(chunk))
                else:
                    body_chunks.append(str(chunk).encode("utf-8"))
            body_bytes = b"".join(body_chunks)
        else:
            body_bytes = bytes(getattr(response, "body", b""))

        try:
            pipe = redis.pipeline()
            pipe.set(cache_key, body_bytes.decode("utf-8"), ex=rule.ttl_seconds)
            pipe.sadd(f"cache:group:{rule.group}", cache_key)
            pipe.expire(f"cache:group:{rule.group}", rule.ttl_seconds * 2)
            await pipe.execute()
        except (RedisError, TimeoutError, OSError) as exc:
            logger.warning("cache_write_failed", key=cache_key, error=str(exc))

        headers = dict(response.headers)
        headers["X-Redis-Cache"] = "MISS"
        headers["Cache-Control"] = f"public, max-age={rule.ttl_seconds}"
        headers.pop("content-length", None)
        return Response(
            content=body_bytes,
            status_code=response.status_code,
            media_type=response.media_type,
            headers=headers,
        )

    response.headers["X-Redis-Cache"] = "BYPASS"
    return response
