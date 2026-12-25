"""Security hardening: CORS, docs toggles, magic bytes and stricter limits."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

import app.api as api_module
from app.config import Settings
from app.deps import create_app_state
from app.formats import magic_bytes_match
from app.main import create_app
from tests.conftest import make_docx_bytes, make_png_bytes


def test_production_rejects_wildcard_cors():
    with pytest.raises(ValidationError):
        Settings(environment="production", cors_origins=["*"])

    cfg = Settings(environment="production", cors_origins=["https://sakuberkas.example"])
    assert cfg.cors_origins == ["https://sakuberkas.example"]


def test_docs_and_redoc_flags_read_from_env(monkeypatch):
    monkeypatch.setenv("SAKUBERKAS_DOCS_ENABLED", "false")
    monkeypatch.setenv("SAKUBERKAS_REDOC_ENABLED", "false")
    cfg = Settings()
    assert cfg.docs_enabled is False
    assert cfg.redoc_enabled is False


def test_redoc_available_by_default(client):
    assert client.get("/docs").status_code == 200
    assert client.get("/redoc").status_code == 200
    assert client.get("/openapi.json").status_code == 200


def test_docs_master_switch_also_disables_redoc(settings, redis_client):
    hidden = settings.model_copy(update={"docs_enabled": False, "redoc_enabled": True})
    state = create_app_state(hidden, redis_client=redis_client)
    application = create_app(hidden, state=state)
    with TestClient(application) as client:
        assert client.get("/docs").status_code == 404
        assert client.get("/redoc").status_code == 404
        assert client.get("/openapi.json").status_code == 404


def test_redoc_alone_can_be_disabled(settings, redis_client):
    no_redoc = settings.model_copy(update={"docs_enabled": True, "redoc_enabled": False})
    state = create_app_state(no_redoc, redis_client=redis_client)
    application = create_app(no_redoc, state=state)
    with TestClient(application) as client:
        assert client.get("/docs").status_code == 200
        assert client.get("/redoc").status_code == 404
        assert client.get("/openapi.json").status_code == 200


def test_docs_and_redoc_can_be_disabled(settings, redis_client):
    hidden = settings.model_copy(update={"docs_enabled": False, "redoc_enabled": False})
    state = create_app_state(hidden, redis_client=redis_client)
    application = create_app(hidden, state=state)
    with TestClient(application) as client:
        assert client.get("/docs").status_code == 404
        assert client.get("/redoc").status_code == 404
        assert client.get("/openapi.json").status_code == 404


@pytest.mark.parametrize(
    ("extension", "header"),
    [
        (".pdf", b"%PDF-1.7\n"),
        (".jpg", b"\xff\xd8\xff\xe0\x00\x10JFIF"),
        (".jpeg", b"\xff\xd8\xff\xe1\x00\x10Exif"),
        (".png", b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"),
        (".webp", b"RIFF\x24\x00\x00\x00WEBPVP8 "),
        (".docx", b"PK\x03\x04\x14\x00\x06\x00"),
        (".xlsx", b"PK\x03\x04\x14\x00\x06\x00"),
        (".pptx", b"PK\x05\x06" + b"\x00" * 18),
        (".doc", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
        (".xls", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
        (".ppt", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
    ],
)
def test_magic_bytes_match_valid_headers(extension, header):
    assert magic_bytes_match(extension, header)


@pytest.mark.parametrize(
    ("extension", "header"),
    [
        (".pdf", b"\x89PNG\r\n\x1a\n"),
        (".png", b"bukan png"),
        (".docx", b"%PDF-1.7\n"),
        (".webp", b"RIFF\x24\x00\x00\x00WAVE"),
        (".jpg", b"GIF89a"),
        (".exe", b"MZ"),
    ],
)
def test_magic_bytes_reject_mismatched_headers(extension, header):
    assert not magic_bytes_match(extension, header)


def test_convert_rejects_spoofed_png(client, api_key):
    response = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("fake.png", b"bukan gambar sama sekali", "image/png")},
        data={"target": "pdf"},
    )
    assert response.status_code == 415
    assert "tidak sesuai" in response.json()["detail"].lower()


def test_compress_rejects_spoofed_pdf(client, api_key):
    response = client.post(
        "/api/v1/compress",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("fake.pdf", make_png_bytes(), "application/pdf")},
        data={"level": "medium"},
    )
    assert response.status_code == 415


def test_pdf_tool_rejects_non_pdf_bytes(client, api_key):
    response = client.post(
        "/api/v1/pdf-tool",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("fake.pdf", b"bukan pdf", "application/pdf")},
        data={"operation": "repair"},
    )
    assert response.status_code == 415


def test_remove_bg_rejects_spoofed_png(client, api_key):
    response = client.post(
        "/api/v1/photo/remove-bg",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("pasfoto.png", b"%PDF-1.7\n", "image/png")},
    )
    assert response.status_code == 415


def test_upload_rate_limit_is_strict(app, client, api_key, settings, monkeypatch):
    monkeypatch.setattr(settings, "upload_rate_limit_per_min", 1)
    headers = {"X-API-Key": api_key["key"]}
    first = client.post(
        "/api/v1/convert",
        headers=headers,
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert first.status_code == 202, first.text
    second = client.post(
        "/api/v1/convert",
        headers=headers,
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert second.status_code == 429
    assert "unggah" in second.json()["detail"].lower()
    assert second.headers.get("Retry-After") == "60"


def test_rembg_rate_limit_is_strict(app, client, api_key, settings, monkeypatch):
    monkeypatch.setattr(settings, "rembg_rate_limit_per_hour", 1)
    headers = {"X-API-Key": api_key["key"]}
    first = client.post(
        "/api/v1/photo/remove-bg",
        headers=headers,
        files={"file": ("pasfoto.png", make_png_bytes(), "image/png")},
    )
    assert first.status_code == 202, first.text
    second = client.post(
        "/api/v1/photo/remove-bg",
        headers=headers,
        files={"file": ("pasfoto.png", make_png_bytes(), "image/png")},
    )
    assert second.status_code == 429
    assert "hapus latar" in second.json()["detail"].lower()
    assert second.headers.get("Retry-After") == "3600"


def test_ai_rate_limit_per_minute(app, client, api_key, settings, monkeypatch):
    async def fake_generate(prompt: str, cfg) -> str:
        return "Ringkasan uji."

    monkeypatch.setattr(api_module, "_generate_gemini", fake_generate)
    monkeypatch.setattr(settings, "ai_rate_limit_per_min", 1)
    headers = {"X-API-Key": api_key["key"]}
    payload = {"text": "Isi dokumen uji.", "language": "Bahasa Indonesia"}
    first = client.post("/api/v1/ai/summarize", headers=headers, json=payload)
    assert first.status_code == 200, first.text
    second = client.post("/api/v1/ai/summarize", headers=headers, json=payload)
    assert second.status_code == 429
    assert "per menit" in second.json()["detail"].lower()
    assert second.headers.get("Retry-After") == "60"
