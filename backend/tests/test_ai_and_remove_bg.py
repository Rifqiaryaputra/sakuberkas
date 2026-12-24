"""PDF Intelligence (Gemini proxy) and photo background removal tests."""

from __future__ import annotations

import sys
import types

import pytest
from PIL import Image

import app.api as api_module
from app.storage import job_paths, settings_jobs_root
from tests.conftest import make_png_bytes


def test_ai_summarize_requires_non_empty_text(app, client, api_key):
    response = client.post(
        "/api/v1/ai/summarize",
        headers={"X-API-Key": api_key["key"]},
        json={"text": "   "},
    )
    assert response.status_code == 422


def test_ai_translate_rejects_too_long_text(app, client, api_key, settings, monkeypatch):
    monkeypatch.setattr(settings, "ai_max_input_chars", 10)
    response = client.post(
        "/api/v1/ai/translate",
        headers={"X-API-Key": api_key["key"]},
        json={"text": "x" * 50, "target_lang": "English"},
    )
    assert response.status_code == 422


def test_ai_returns_503_when_key_missing(app, client, api_key, settings, monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", None)
    response = client.post(
        "/api/v1/ai/summarize",
        headers={"X-API-Key": api_key["key"]},
        json={"text": "Dokumen uji ringkas."},
    )
    assert response.status_code == 503


def test_ai_summarize_proxies_gemini(app, client, api_key, monkeypatch):
    captured: list[str] = []

    async def fake_generate(prompt: str, settings) -> str:
        captured.append(prompt)
        return "Ringkasan: dokumen uji."

    monkeypatch.setattr(api_module, "_generate_gemini", fake_generate)
    response = client.post(
        "/api/v1/ai/summarize",
        headers={"X-API-Key": api_key["key"]},
        json={"text": "Isi penting dokumen.", "language": "Bahasa Indonesia"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["result"] == "Ringkasan: dokumen uji."
    assert "Isi penting dokumen." in captured[0]


def test_pdf_ai_translate_uses_target_language(app, client, api_key, monkeypatch):
    captured: list[str] = []

    async def fake_generate(prompt: str, settings) -> str:
        captured.append(prompt)
        return "Translated text"

    monkeypatch.setattr(api_module, "_generate_gemini", fake_generate)
    response = client.post(
        "/api/v1/pdf/ai",
        headers={"X-API-Key": api_key["key"]},
        json={"action": "translate", "text": "Halo dunia", "target_lang": "Japanese"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["result"] == "Translated text"
    assert "Japanese" in captured[0]


def test_remove_bg_enqueues_job(app, client, api_key, arq_pool, settings):
    response = client.post(
        "/api/v1/photo/remove-bg",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("pasfoto.png", make_png_bytes(), "image/png")},
    )
    assert response.status_code == 202, response.text
    body = response.json()
    assert body["status"] == "queued"
    assert arq_pool.jobs and arq_pool.jobs[-1][0] == "run_job"
    paths = job_paths(settings_jobs_root(settings), body["jobId"])
    assert (paths.input_dir / "input.png").exists()


def test_remove_bg_rejects_non_image(app, client, api_key):
    response = client.post(
        "/api/v1/photo/remove-bg",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("dokumen.pdf", b"%PDF-1.4\n", "application/pdf")},
    )
    assert response.status_code == 422


def test_process_remove_bg_uses_rembg_session(tmp_path, monkeypatch):
    from app.config import Settings
    from app.processing import process_remove_bg

    calls: list[dict] = []

    class FakeSession:
        pass

    fake_rembg = types.ModuleType("rembg")
    fake_rembg.new_session = lambda model: FakeSession()
    fake_rembg.last_model = None

    def fake_remove(image, **kwargs):
        calls.append({"size": image.size, **kwargs})
        return Image.new("RGBA", image.size, (0, 0, 0, 0))

    original_new_session = fake_rembg.new_session

    def tracked_new_session(model):
        fake_rembg.last_model = model
        return original_new_session(model)

    fake_rembg.new_session = tracked_new_session
    fake_rembg.remove = fake_remove
    monkeypatch.setitem(sys.modules, "rembg", fake_rembg)

    source = tmp_path / "input.png"
    source.write_bytes(make_png_bytes(size=(32, 32)))
    cfg = Settings(rembg_model="isnet-general-use", rembg_max_pixels=1_000_000)
    result = process_remove_bg(source, tmp_path, "foto.png", cfg)

    assert result.output_name == "foto_nobg.png"
    assert result.output_path.exists()
    assert fake_rembg.last_model == "isnet-general-use"
    assert calls and calls[0]["alpha_matting"] is True
    assert calls[0]["alpha_matting_foreground_threshold"] == 240
    assert calls[0]["alpha_matting_background_threshold"] == 10
    assert calls[0]["alpha_matting_erode_size"] == 5


def test_settings_reads_plain_gemini_and_rembg_env(monkeypatch):
    from app.config import Settings

    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-custom")
    monkeypatch.setenv("REMBG_MODEL", "birefnet-portrait")
    cfg = Settings()
    assert cfg.gemini_api_key == "test-key"
    assert cfg.gemini_model == "gemini-custom"
    assert cfg.rembg_model == "birefnet-portrait"
