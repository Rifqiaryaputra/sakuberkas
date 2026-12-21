"""Convert/compress upload validation and request-level behaviour."""

from __future__ import annotations

from app.storage import job_paths, settings_jobs_root
from tests.conftest import make_docx_bytes, make_png_bytes


def test_convert_docx_to_pdf_enqueues_job(app, client, api_key, arq_pool, settings):
    response = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("laporan.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert response.status_code == 202, response.text
    body = response.json()
    assert body["status"] == "queued"
    assert len(body["jobId"]) == 36
    assert body["queue"]["max_jobs"] == 2
    assert arq_pool.jobs and arq_pool.jobs[0][0] == "run_job"
    job_id = body["jobId"]
    paths = job_paths(settings_jobs_root(settings), job_id)
    assert (paths.input_dir / "input.docx").exists()


def test_convert_rejects_unsupported_target(app, client, api_key):
    response = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("laporan.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "exe"},
    )
    assert response.status_code == 422


def test_convert_rejects_bad_extension(app, client, api_key):
    response = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("virus.exe", b"MZ", "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert response.status_code == 415


def test_upload_size_limit(app, client, api_key, settings, monkeypatch):
    monkeypatch.setattr(settings, "max_upload_bytes", 1024)
    payload = b"x" * 4096
    response = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("big.docx", payload, "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert response.status_code == 413


def test_compress_pdf_and_office(app, client, api_key):
    pdf_response = client.post(
        "/api/v1/compress",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("document.pdf", b"%PDF-1.4\n", "application/pdf")},
        data={"level": "sedang"},
    )
    assert pdf_response.status_code == 202
    office_response = client.post(
        "/api/v1/compress",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("document.docx", make_docx_bytes(), "application/octet-stream")},
        data={"level": "maximum"},
    )
    assert office_response.status_code == 202


def test_compress_rejects_unknown_level(app, client, api_key):
    response = client.post(
        "/api/v1/compress",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("document.pdf", b"%PDF-1.4\n", "application/pdf")},
        data={"level": "extreme"},
    )
    assert response.status_code == 422


def test_compress_rejects_image(app, client, api_key):
    response = client.post(
        "/api/v1/compress",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("foto.png", make_png_bytes(), "image/png")},
        data={"level": "medium"},
    )
    assert response.status_code == 422


def test_status_polling_does_not_consume_rate_limit(app, client, api_key):
    """Polling GET /jobs/{id} must not burn the 30/min processing budget."""

    from sqlmodel import Session

    from app.db import ApiKey, make_engine

    engine = make_engine(app.state.sakuberkas.settings.database_url)
    with Session(engine) as session:
        record = session.get(ApiKey, api_key["id"])
        record.rate_limit_per_min = 2
        session.add(record)
        session.commit()
    app.state.sakuberkas.redis._inner.flushdb()

    created = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert created.status_code == 202
    job_id = created.json()["jobId"]

    # Ten polls: far more than the 2/min processing budget.
    for _ in range(10):
        polled = client.get(f"/api/v1/jobs/{job_id}", headers={"X-API-Key": api_key["key"]})
        assert polled.status_code == 200, polled.text

    # A fresh processing request still gets one more slot (1 used, 1 left).
    second = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert second.status_code == 202, second.text


def test_status_requires_api_key(client):
    response = client.get("/api/v1/jobs/does-not-exist")
    assert response.status_code == 401


def test_status_hides_other_keys_job(client, api_key, settings):
    from sqlmodel import Session

    from app.db import ApiKey, make_engine
    from app.security import generate_api_key

    created = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert created.status_code == 202
    job_id = created.json()["jobId"]

    engine = make_engine(settings.database_url)
    full, prefix, key_hash = generate_api_key()
    with Session(engine) as session:
        session.add(
            ApiKey(
                name="other",
                key_prefix=prefix,
                key_hash=key_hash,
                rate_limit_per_min=30,
                monthly_quota=500,
                is_active=True,
            )
        )
        session.commit()

    other = client.get(f"/api/v1/jobs/{job_id}", headers={"X-API-Key": full})
    assert other.status_code == 404


def test_worker_settings_enforce_max_jobs_two():
    from app.config import Settings
    from app.worker import WorkerSettings, build_worker_settings

    assert WorkerSettings.max_jobs == 2
    bound = build_worker_settings(Settings(arq_max_jobs=2))
    assert bound.max_jobs == 2
    assert "run_job" in [getattr(fn, "__name__", str(fn)) for fn in bound.functions]


def test_third_job_queues_while_two_are_active(app, client, api_key, arq_pool):
    """'Job ke-3 saat 2 job berjalan masuk antrean' (kriteria Fase 4)."""

    from sqlmodel import Session

    from app.db import Job, make_engine

    engine = make_engine(app.state.sakuberkas.settings.database_url)
    ids = []
    for _ in range(3):
        created = client.post(
            "/api/v1/convert",
            headers={"X-API-Key": api_key["key"]},
            files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
            data={"target": "pdf"},
        )
        assert created.status_code == 202
        ids.append(created.json()["jobId"])
    # Simulate the first two jobs already being processed by the worker.
    with Session(engine) as session:
        for job_id in ids[:2]:
            job = session.get(Job, job_id)
            job.status = "processing"
            session.add(job)
        session.commit()
    third = client.get(f"/api/v1/jobs/{ids[2]}", headers={"X-API-Key": api_key["key"]})
    assert third.json()["status"] == "queued"
    # All three were enqueued; the worker (max_jobs=2) runs them one at a time.
    assert len(arq_pool.jobs) == 3


def test_health_endpoint(client):
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_docs_available(client):
    response = client.get("/docs")
    assert response.status_code == 200
    schema = client.get("/openapi.json").json()
    assert "/api/v1/convert" in schema["paths"]
    assert "/api/v1/compress" in schema["paths"]
    assert "/api/v1/jobs/{job_id}" in schema["paths"]
    assert "/api/v1/download/{job_id}" in schema["paths"]


def test_cors_only_allows_configured_origins(client):
    allowed = client.options(
        "/api/v1/convert",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"
    blocked = client.options(
        "/api/v1/convert",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert blocked.headers.get("access-control-allow-origin") is None
