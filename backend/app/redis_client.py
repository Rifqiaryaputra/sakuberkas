"""Redis connection helpers."""

from __future__ import annotations

import redis.asyncio as redis

_client: redis.Redis | None = None


def get_redis(url: str) -> redis.Redis:
    """Return a lazily created shared async Redis client for ``url``."""

    global _client
    if _client is None or _client.connection_pool.connection_kwargs.get("url") != url:
        _client = redis.from_url(url, decode_responses=True)
    return _client


def set_redis(client: redis.Redis | None) -> None:
    """Replace the shared client (tests inject fakeredis here)."""

    global _client
    _client = client


def close_redis() -> None:
    global _client
    _client = None
