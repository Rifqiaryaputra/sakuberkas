"""API Key auth, caching, rate limit and quota tests."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.db import ApiKey, UsageLog, make_engine
from app.deps import create_app_state
from app.main import create_app
from tests.conftest import make_docx_bytes


def _auth(key: str) -> dict[str, str]:
    return {"X-API-Key": key}


def test_public_requests_allowed_when_turnstile_disabled(client):
    # Test fixture disables Turnstile so the public path can be exercised.
    response = client.post(
        "/api/v1/convert",
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert response.status_code == 202


def test_public_requests_blocked_without_turnstile_when_enabled(settings, redis_client, arq_pool):
    strict = settings.model_copy(update={"require_turnstile": True, "turnstile_secret": "secret"})
    state = create_app_state(strict, redis_client=redis_client)
    application = create_app(strict, state=state)
    with TestClient(application) as strict_client:
        response = strict_client.post(
            "/api/v1/convert",
            files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
            data={"target": "pdf"},
        )
    assert response.status_code == 403
    assert "Turnstile" in response.json()["detail"]


def test_unknown_api_key_is_rejected(client):
    response = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": "sb_live_doesnotexist"},
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert response.status_code == 401


def test_malformed_api_key_is_rejected(client):
    response = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": "not-a-valid-key"},
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert response.status_code == 401


def test_api_key_is_cached_in_redis(app, client, api_key, settings):
    headers = _auth(api_key["key"])
    response = client.post(
        "/api/v1/convert",
        headers=headers,
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert response.status_code == 202, response.text
    cache_key = f"sakuberkas:api-key:{api_key['hash']}"
    sync_redis = app.state.sakuberkas.redis._inner
    value = sync_redis.get(cache_key)
    assert value is not None
    ttl = int(sync_redis.ttl(cache_key))
    assert 0 < ttl <= settings.api_key_cache_ttl_seconds


def test_inactive_api_key_is_forbidden(app, client, settings, api_key):
    engine = make_engine(settings.database_url)
    with Session(engine) as session:
        record = session.get(ApiKey, api_key["id"])
        record.is_active = False
        session.add(record)
        session.commit()
    response = client.post(
        "/api/v1/convert",
        headers=_auth(api_key["key"]),
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert response.status_code == 403


def test_rate_limit_per_minute(app, client, api_key, monkeypatch, settings):
    monkeypatch.setattr(settings, "api_rate_limit_per_min", 2)
    # Re-create key with limit 2 so resolve returns it.
    engine = make_engine(settings.database_url)
    with Session(engine) as session:
        record = session.get(ApiKey, api_key["id"])
        record.rate_limit_per_min = 2
        session.add(record)
        session.commit()
    # Clear cache so the updated limit is loaded from DB.
    app.state.sakuberkas.redis._inner.flushdb()
    for _ in range(2):
        response = client.post(
            "/api/v1/convert",
            headers=_auth(api_key["key"]),
            files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
            data={"target": "pdf"},
        )
        assert response.status_code == 202
    blocked = client.post(
        "/api/v1/convert",
        headers=_auth(api_key["key"]),
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert blocked.status_code == 429
    assert blocked.headers.get("Retry-After") == "60"


def test_monthly_quota(app, client, api_key, settings):
    engine = make_engine(settings.database_url)
    with Session(engine) as session:
        record = session.get(ApiKey, api_key["id"])
        record.monthly_quota = 1
        session.add(record)
        session.commit()
    app.state.sakuberkas.redis._inner.flushdb()
    first = client.post(
        "/api/v1/convert",
        headers=_auth(api_key["key"]),
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert first.status_code == 202
    second = client.post(
        "/api/v1/convert",
        headers=_auth(api_key["key"]),
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert second.status_code == 429
    assert "kuota" in second.json()["detail"].lower()


def test_usage_log_written(app, client, api_key, settings):
    response = client.post(
        "/api/v1/convert",
        headers=_auth(api_key["key"]),
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert response.status_code == 202
    engine = make_engine(settings.database_url)
    with Session(engine) as session:
        logs = session.exec(select(UsageLog)).all()
        assert len(logs) == 1
        assert logs[0].api_key_id == api_key["id"]
        assert logs[0].endpoint == "convert"


def test_public_rate_limit_per_ip(app, client, settings, monkeypatch):
    # Turnstile disabled via settings.require_turnstile False in fixture.
    monkeypatch.setattr(settings, "public_rate_limit_per_hour", 2)
    # Settings object held by app state is the same object.
    for _ in range(2):
        response = client.post(
            "/api/v1/convert",
            files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
            data={"target": "pdf"},
        )
        assert response.status_code == 202
    blocked = client.post(
        "/api/v1/convert",
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert blocked.status_code == 429
    assert "web publik" in blocked.json()["detail"].lower()


def test_turnstile_required_when_enabled(settings, redis_client, arq_pool):
    strict = settings.model_copy(update={"require_turnstile": True, "turnstile_secret": "secret"})
    state = create_app_state(strict, redis_client=redis_client)
    application = create_app(strict, state=state)
    with TestClient(application) as client:
        response = client.post(
            "/api/v1/convert",
            files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
            data={"target": "pdf"},
        )
        assert response.status_code == 403
        # With a token header but no network verification it should still fail
        # when the verifier rejects (we did not mock httpx here).
        response = client.post(
            "/api/v1/convert",
            headers={"X-Turnstile-Token": "dummy"},
            files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
            data={"target": "pdf"},
        )
        assert response.status_code in (403, 429)
