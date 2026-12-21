"""ARQ queue integration used by the FastAPI side."""

from __future__ import annotations

import logging
from typing import Any

from arq import create_pool
from arq.connections import ArqRedis, RedisSettings

from app.config import Settings

logger = logging.getLogger("sakuberkas.queue")

_pool: ArqRedis | None = None
_pool_url: str | None = None
_injected: bool = False


async def get_arq_pool(settings: Settings) -> ArqRedis:
    global _pool, _pool_url
    if _injected and _pool is not None:
        return _pool
    if _pool is None or _pool_url != settings.redis_url:
        _pool = await create_pool(
            RedisSettings.from_dsn(settings.redis_url),
            default_queue_name=settings.arq_queue_name,
        )
        _pool_url = settings.redis_url
    return _pool


def set_arq_pool(pool: Any | None) -> None:
    """Inject a pool (tests) or reset the module cache when ``pool`` is None."""

    global _pool, _pool_url, _injected
    if pool is None:
        _pool = None
        _pool_url = None
        _injected = False
        return
    _pool = pool
    _pool_url = None
    _injected = True


async def close_arq_pool() -> None:
    global _pool, _pool_url, _injected
    if _pool is not None:
        try:
            await _pool.aclose()
        except Exception:  # pragma: no cover
            pass
    _pool = None
    _pool_url = None
    _injected = False


async def enqueue_job(settings: Settings, function_name: str, job_id: str) -> None:
    pool = await get_arq_pool(settings)
    await pool.enqueue_job(function_name, job_id, _job_id=job_id)
