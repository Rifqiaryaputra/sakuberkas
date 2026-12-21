"""Security helpers: API key format, hashing, Redis caching and rate limiting."""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime

import redis.asyncio as redis
from sqlmodel import Session, select

from app.db import ApiKey, utcnow

API_KEY_PREFIX = "sb_live_"
KEY_PREFIX_DISPLAY = 12  # "sb_live_" + first 4 random characters


@dataclass(slots=True)
class KeyRecord:
    id: int
    name: str
    key_prefix: str
    is_active: bool
    rate_limit_per_min: int
    monthly_quota: int


def generate_api_key() -> tuple[str, str, str]:
    """Return ``(full_key, display_prefix, sha256_hash)``.

    Format: ``sb_live_`` followed by 32 random bytes encoded as URL-safe base64
    without padding (43 chars). Only the hash is stored in the database.
    """

    raw = secrets.token_urlsafe(32)
    full = f"{API_KEY_PREFIX}{raw}"
    return full, full[:KEY_PREFIX_DISPLAY], hash_api_key(full)


def hash_api_key(full_key: str) -> str:
    return hashlib.sha256(full_key.encode("utf-8")).hexdigest()


def _cache_key(key_hash: str) -> str:
    return f"sakuberkas:api-key:{key_hash}"


async def resolve_api_key(
    session: Session, redis_client: redis.Redis, key_hash: str, ttl_seconds: int
) -> KeyRecord | None:
    """Resolve a hashed API key with a Redis read-through cache.

    Cached values are JSON strings; inactive or unknown keys are cached too
    (negative caching uses a shorter sentinel) so brute force attempts do not
    flood the database.
    """

    cache_key = _cache_key(key_hash)
    try:
        cached = await redis_client.get(cache_key)
    except Exception:  # pragma: no cover - Redis down should not break auth
        cached = None

    if cached:
        try:
            data = json.loads(cached)
        except json.JSONDecodeError:
            data = None
        if data is None:
            return None
        return KeyRecord(*data)

    record = session.exec(select(ApiKey).where(ApiKey.key_hash == key_hash)).first()
    if record is None:
        try:
            await redis_client.set(cache_key, "", ex=min(ttl_seconds, 30))
        except Exception:  # pragma: no cover
            pass
        return None

    resolved = KeyRecord(
        id=record.id or 0,
        name=record.name,
        key_prefix=record.key_prefix,
        is_active=record.is_active,
        rate_limit_per_min=record.rate_limit_per_min,
        monthly_quota=record.monthly_quota,
    )
    try:
        await redis_client.set(
            cache_key,
            json.dumps(
                [
                    resolved.id,
                    resolved.name,
                    resolved.key_prefix,
                    resolved.is_active,
                    resolved.rate_limit_per_min,
                    resolved.monthly_quota,
                ]
            ),
            ex=ttl_seconds,
        )
    except Exception:  # pragma: no cover
        pass
    return resolved


async def invalidate_api_key_cache(redis_client: redis.Redis, key_hash: str) -> None:
    try:
        await redis_client.delete(_cache_key(key_hash))
    except Exception:  # pragma: no cover
        pass


def secure_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


async def sliding_window_hit(
    redis_client: redis.Redis, key: str, limit: int, window_seconds: int
) -> tuple[bool, int]:
    """Increment a sliding-window counter and return ``(allowed, remaining)``.

    The window is implemented with a Redis sorted set: each hit is a unique
    member scored by its timestamp; entries older than ``window_seconds`` are
    trimmed on each call.
    """

    now = datetime.now(UTC).timestamp()
    cutoff = now - window_seconds
    member = f"{now}:{secrets.token_hex(4)}"
    pipe = redis_client.pipeline()
    pipe.zremrangebyscore(key, 0, cutoff)
    pipe.zadd(key, {member: now})
    pipe.zcard(key)
    pipe.expire(key, window_seconds + 1)
    results = await pipe.execute()
    count = int(results[2])
    allowed = count <= limit
    if not allowed:
        # Undo the rejected hit so a blocked client cannot keep growing the set.
        await redis_client.zrem(key, member)
    return allowed, max(limit - count, 0)


async def current_window_count(redis_client: redis.Redis, key: str, window_seconds: int) -> int:
    now = datetime.now(UTC).timestamp()
    await redis_client.zremrangebyscore(key, 0, now - window_seconds)
    return int(await redis_client.zcard(key))


def month_bucket(moment: datetime | None = None) -> str:
    now = moment or utcnow()
    return now.strftime("%Y-%m")


async def monthly_usage(redis_client: redis.Redis, api_key_id: int) -> int:
    bucket = month_bucket()
    try:
        value = await redis_client.get(f"sakuberkas:quota:{api_key_id}:{bucket}")
    except Exception:  # pragma: no cover
        return 0
    return int(value or 0)


async def increment_monthly_usage(
    redis_client: redis.Redis, api_key_id: int, ttl_seconds: int = 40 * 24 * 3600
) -> int:
    key = f"sakuberkas:quota:{api_key_id}:{month_bucket()}"
    value = int(await redis_client.incr(key))
    if value == 1:
        await redis_client.expire(key, ttl_seconds)
    return value
