"""Queue, status polling, download and ownership tests."""

from __future__ import annotations

from datetime import timedelta

from sqlmodel import Session

from app.db import Job, make_engine, utcnow
from app.storage import job_paths, settings_jobs_root
from tests.conftest import make_docx_bytes


def _create_job(client, api_key) -> str:
    response = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("doc.docx", make_docx_bytes(), "application/octet-stream")},
        data={"target": "pdf"},
    )
    assert response.status_code == 202
    return response.json()["jobId"]


def test_job_status_flow(app, client, api_key, settings):
    job_id = _create_job(client, api_key)
    response = client.get(f"/api/v1/jobs/{job_id}", headers={"X-API-Key": api_key["key"]})
    assert response.status_code == 200
    assert response.json()["status"] == "queued"

    engine = make_engine(settings.database_url)
    with Session(engine) as session:
        job = session.get(Job, job_id)
        job.status = "processing"
        job.started_at = utcnow()
        session.add(job)
        session.commit()

    response = client.get(f"/api/v1/jobs/{job_id}", headers={"X-API-Key": api_key["key"]})
    assert response.json()["status"] == "processing"

    paths = job_paths(settings_jobs_root(settings), job_id)
    paths.output_dir.mkdir(parents=True, exist_ok=True)
    (paths.output_dir / "doc.pdf").write_bytes(b"%PDF-1.4\n")
    with Session(engine) as session:
        job = session.get(Job, job_id)
        job.status = "done"
        job.output_name = "doc.pdf"
        job.output_size = 9
        job.finished_at = utcnow()
        job.expires_at = utcnow() + timedelta(minutes=30)
        session.add(job)
        session.commit()

    response = client.get(f"/api/v1/jobs/{job_id}", headers={"X-API-Key": api_key["key"]})
    body = response.json()
    assert body["status"] == "done"
    assert body["download_url"] == f"/api/v1/download/{job_id}"

    download = client.get(f"/api/v1/download/{job_id}", headers={"X-API-Key": api_key["key"]})
    assert download.status_code == 200
    assert download.content.startswith(b"%PDF-1.4")
    assert "attachment" in download.headers["content-disposition"]


def test_download_before_done_returns_409(app, client, api_key):
    job_id = _create_job(client, api_key)
    response = client.get(f"/api/v1/download/{job_id}", headers={"X-API-Key": api_key["key"]})
    assert response.status_code == 409


def test_unknown_job_returns_404(client, api_key):
    response = client.get("/api/v1/jobs/unknown-id", headers={"X-API-Key": api_key["key"]})
    assert response.status_code == 404


def test_other_api_key_cannot_read_job(app, client, api_key, settings):
    job_id = _create_job(client, api_key)
    engine = make_engine(settings.database_url)
    from app.db import ApiKey
    from app.security import generate_api_key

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
    response = client.get(f"/api/v1/jobs/{job_id}", headers={"X-API-Key": full})
    assert response.status_code == 404


def test_expired_output_returns_410(app, client, api_key, settings):
    job_id = _create_job(client, api_key)
    engine = make_engine(settings.database_url)
    paths = job_paths(settings_jobs_root(settings), job_id)
    paths.output_dir.mkdir(parents=True, exist_ok=True)
    with Session(engine) as session:
        job = session.get(Job, job_id)
        job.status = "done"
        job.output_name = "doc.pdf"
        job.finished_at = utcnow()
        session.add(job)
        session.commit()
    response = client.get(f"/api/v1/download/{job_id}", headers={"X-API-Key": api_key["key"]})
    assert response.status_code == 410
