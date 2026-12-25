"""Authentication and abuse-protection dependencies."""

from __future__ import annotations

import hmac

from fastapi import Depends, Header, HTTPException, Request, status
from sqlmodel import Session

from app.config import Settings
from app.db import ApiKey, Job, utcnow
from app.deps import AppState, AuthContext, RedisDep, SessionDep, StateDep
from app.security import (
    hash_api_key,
    monthly_usage,
    resolve_api_key,
    sliding_window_hit,
)
from app.turnstile import TURNSTILE_HEADER, verify_turnstile


def client_ip_from(request: Request) -> str:
    """Resolve the real client IP when running behind Nginx/Cloudflare Tunnel.

    ``CF-Connecting-IP`` is set by Cloudflare; ``X-Forwarded-For`` is set by the
    local reverse proxy. Both are trusted only because the API is not exposed
    directly (PRD: IP rumah tersembunyi lewat Cloudflare Tunnel).
    """

    cf_ip = request.headers.get("cf-connecting-ip")
    if cf_ip:
        return cf_ip.split(",")[0].strip()
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _parse_api_key_header(value: str | None) -> str | None:
    if value is None:
        return None
    candidate = value.strip()
    if not candidate:
        return None
    if candidate.lower().startswith("bearer "):
        candidate = candidate[7:].strip()
    return candidate or None


async def _authenticate_api_key(
    request: Request,
    session: Session,
    redis,
    state: AppState,
    x_api_key: str | None,
) -> AuthContext:
    """Validate an API key without consuming the processing rate limit."""

    settings: Settings = state.settings
    client_ip = client_ip_from(request)
    key_value = _parse_api_key_header(x_api_key)
    if key_value is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Header X-API-Key wajib diisi.",
        )
    if not key_value.startswith("sb_live_"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Format X-API-Key tidak valid. Gunakan kunci berawalan sb_live_.",
        )
    key_hash = hash_api_key(key_value)
    record = await resolve_api_key(session, redis, key_hash, settings.api_key_cache_ttl_seconds)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="API Key tidak dikenal.",
        )
    if not record.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="API Key sudah dinonaktifkan.",
        )
    # Throttled last_used_at update (once per cache TTL).
    last_used_key = f"sakuberkas:last-used:{record.id}"
    if await redis.set(last_used_key, "1", ex=settings.api_key_cache_ttl_seconds, nx=True):
        with Session(state.engine) as update_session:  # type: ignore[arg-type]
            db_key = update_session.get(ApiKey, record.id)
            if db_key is not None:
                db_key.last_used_at = utcnow()
                update_session.add(db_key)
                update_session.commit()
    request.state.api_key_id = record.id
    return AuthContext(api_key=record, client_ip=client_ip, via_api_key=True)


async def enforce_request_limits(
    request: Request,
    session: SessionDep,
    redis: RedisDep,
    state: StateDep,
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> AuthContext:
    """Resolve either API key (``X-API-Key``) or public web protection.

    - API key present: validate hash, active flag, per-key sliding window
      (default 30/min) and monthly quota (default 500/month).
    - No API key: verify Cloudflare Turnstile token and apply per-IP sliding
      window (default 15/hour).
    """

    settings: Settings = state.settings
    client_ip = client_ip_from(request)
    key_value = _parse_api_key_header(x_api_key)

    if key_value is not None:
        if not key_value.startswith("sb_live_"):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Format X-API-Key tidak valid. Gunakan kunci berawalan sb_live_.",
            )
        key_hash = hash_api_key(key_value)
        record = await resolve_api_key(session, redis, key_hash, settings.api_key_cache_ttl_seconds)
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="API Key tidak dikenal.",
            )
        if not record.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="API Key sudah dinonaktifkan.",
            )
        rate_key = f"sakuberkas:ratelimit:key:{record.id}"
        allowed, remaining = await sliding_window_hit(
            redis, rate_key, record.rate_limit_per_min, 60
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    f"Rate limit API Key tercapai ({record.rate_limit_per_min} permintaan/menit)."
                ),
                headers={"Retry-After": "60", "X-RateLimit-Remaining": "0"},
            )
        # Any authenticated call counts toward last_used_at (throttled: only
        # write once per cache TTL to keep SQLite load low).
        last_used_key = f"sakuberkas:last-used:{record.id}"
        if await redis.set(last_used_key, "1", ex=settings.api_key_cache_ttl_seconds, nx=True):
            with Session(state.engine) as update_session:  # type: ignore[arg-type]
                db_key = update_session.get(ApiKey, record.id)
                if db_key is not None:
                    db_key.last_used_at = utcnow()
                    update_session.add(db_key)
                    update_session.commit()
        used = await monthly_usage(redis, record.id)
        if used >= record.monthly_quota:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Kuota bulanan API Key habis ({record.monthly_quota} proses/bulan).",
                headers={"Retry-After": "86400"},
            )
        request.state.rate_limit_remaining = remaining
        request.state.api_key_id = record.id
        return AuthContext(api_key=record, client_ip=client_ip, via_api_key=True)

    # Public web path: Turnstile + per-IP hourly limit.
    token = request.headers.get(TURNSTILE_HEADER) or request.headers.get("x-turnstile-token")
    if not await verify_turnstile(token, settings, client_ip):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verifikasi Turnstile gagal atau token tidak ada.",
        )
    rate_key = f"sakuberkas:ratelimit:ip:{client_ip}"
    allowed, remaining = await sliding_window_hit(
        redis, rate_key, settings.public_rate_limit_per_hour, 3600
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Batas akses web publik tercapai "
                f"({settings.public_rate_limit_per_hour} proses/jam per IP)."
            ),
            headers={"Retry-After": "3600", "X-RateLimit-Remaining": "0"},
        )
    request.state.rate_limit_remaining = remaining
    return AuthContext(api_key=None, client_ip=client_ip, via_api_key=False)


def rate_limit_scope(auth: AuthContext) -> str:
    return f"key:{auth.api_key.id}" if auth.api_key else f"ip:{auth.client_ip}"


async def enforce_upload_limits(
    state: StateDep,
    redis: RedisDep,
    auth: AuthContext = Depends(enforce_request_limits),
) -> AuthContext:
    """Extra strict per-minute budget for all file-upload endpoints."""

    settings = state.settings
    allowed, _remaining = await sliding_window_hit(
        redis,
        f"sakuberkas:ratelimit:upload:{rate_limit_scope(auth)}",
        settings.upload_rate_limit_per_min,
        60,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Batas unggah tercapai "
                f"({settings.upload_rate_limit_per_min} unggahan/menit). Coba lagi sebentar."
            ),
            headers={"Retry-After": "60", "X-RateLimit-Remaining": "0"},
        )
    return auth


async def enforce_rembg_limits(
    state: StateDep,
    redis: RedisDep,
    auth: AuthContext = Depends(enforce_upload_limits),
) -> AuthContext:
    """Upload limits plus a tighter hourly budget for background removal."""

    settings = state.settings
    allowed, _remaining = await sliding_window_hit(
        redis,
        f"sakuberkas:ratelimit:rembg:{rate_limit_scope(auth)}",
        settings.rembg_rate_limit_per_hour,
        3600,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Batas hapus latar tercapai "
                f"({settings.rembg_rate_limit_per_hour} permintaan/jam). Coba lagi nanti."
            ),
            headers={"Retry-After": "3600", "X-RateLimit-Remaining": "0"},
        )
    return auth


async def require_api_key(
    request: Request,
    session: SessionDep,
    redis: RedisDep,
    state: StateDep,
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> AuthContext:
    """Auth-only dependency for read-only endpoints (status polling, download).

    Polling a job status must not burn the 30/min processing budget, so this
    validates the key (format, active flag, hash) without touching the sliding
    window or quota counter. Keys are the only accepted credential here: jobs
    created via API key can only be inspected with the same key.
    """

    return await _authenticate_api_key(request, session, redis, state, x_api_key)


async def require_job_access(
    request: Request,
    job_id: str,
    session: SessionDep,
    redis: RedisDep,
    state: StateDep,
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    x_job_token: str | None = Header(default=None, alias="X-Job-Token"),
) -> AuthContext:
    """Auth for read-only endpoints: API-key jobs use ``X-API-Key``.

    Jobs created from the public web (no API key, protected by Turnstile +
    per-IP rate limit on creation) receive an opaque ``jobToken`` in the
    ``202`` response. The browser sends it back as ``X-Job-Token`` to poll
    status and download the result, so public users never need an API key
    while job IDs alone are not enough to read someone else's job.
    """

    if _parse_api_key_header(x_api_key) is not None:
        return await _authenticate_api_key(request, session, redis, state, x_api_key)

    token = (x_job_token or "").strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sertakan X-API-Key atau X-Job-Token.",
        )
    job = session.get(Job, job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job tidak ditemukan.",
        )
    if job.api_key_id is not None or not job.public_token_hash:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Job ini dibuat lewat API Key; sertakan X-API-Key yang sama.",
        )
    if not hmac.compare_digest(job.public_token_hash, hash_api_key(token)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token job tidak valid.",
        )
    return AuthContext(api_key=None, client_ip=client_ip_from(request), via_api_key=False)


AuthDep = Depends(enforce_request_limits)
ReadAuthDep = Depends(require_api_key)
JobReadDep = Depends(require_job_access)
