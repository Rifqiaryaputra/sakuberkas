"""Cloudflare Turnstile verification for public (no API key) web traffic."""

from __future__ import annotations

import httpx

from app.config import Settings

TURNSTILE_HEADER = "X-Turnstile-Token"


class TurnstileError(Exception):
    """Raised when a Turnstile token is missing or rejected."""


async def verify_turnstile(token: str | None, settings: Settings, remote_ip: str | None) -> bool:
    if not settings.require_turnstile:
        return True
    if not token:
        return False
    if not settings.turnstile_secret:
        # Without a secret, Turnstile cannot be verified. Fail closed for public
        # traffic unless the operator explicitly disabled it.
        return False

    payload = {"secret": settings.turnstile_secret, "response": token}
    if remote_ip:
        payload["remoteip"] = remote_ip

    try:
        async with httpx.AsyncClient(timeout=settings.turnstile_timeout_seconds) as client:
            response = await client.post(settings.turnstile_verify_url, data=payload)
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError):
        return False
    return bool(data.get("success"))
