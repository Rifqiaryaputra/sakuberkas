"""Public web jobs: per-job token for polling/downloading without an API key."""

from __future__ import annotations

from sqlmodel import Session

from app.db import Job, make_engine
from app.storage import job_paths, settings_jobs_root
from tests.conftest import make_png_bytes


def _submit_public_png(client) -> dict:
    response = client.post(
        "/api/v1/convert",
        files={"file": ("foto.png", make_png_bytes(), "image/png")},
        data={"target": "pdf"},
    )
    assert response.status_code == 202, response.text
    return response.json()


def test_public_job_token_allows_poll_without_api_key(client):
    accepted = _submit_public_png(client)
    job_id = accepted["jobId"]
    token = accepted["jobToken"]
    assert token and len(token) >= 32

    # No credential at all -> 401 (same as before).
    assert client.get(f"/api/v1/jobs/{job_id}").status_code == 401
    # Wrong token -> 401.
    assert client.get(f"/api/v1/jobs/{job_id}", headers={"X-Job-Token": "salah"}).status_code == 401
    # Correct token -> 200.
    polled = client.get(f"/api/v1/jobs/{job_id}", headers={"X-Job-Token": token})
    assert polled.status_code == 200
    assert polled.json()["id"] == job_id


def test_public_job_token_download_after_done(client, settings):
    accepted = _submit_public_png(client)
    job_id = accepted["jobId"]
    token = accepted["jobToken"]

    engine = make_engine(settings.database_url)
    paths = job_paths(settings_jobs_root(settings), job_id)
    paths.output_dir.mkdir(parents=True, exist_ok=True)
    (paths.output_dir / "foto.pdf").write_bytes(b"%PDF-1.4\npublic\n")
    with Session(engine) as session:
        job = session.get(Job, job_id)
        assert job is not None
        assert job.api_key_id is None
        # Only the hash is stored, never the plaintext token.
        assert job.public_token_hash and token not in job.public_token_hash
        job.status = "done"
        job.output_name = "foto.pdf"
        session.add(job)
        session.commit()

    assert client.get(f"/api/v1/download/{job_id}").status_code == 401
    response = client.get(f"/api/v1/download/{job_id}", headers={"X-Job-Token": token})
    assert response.status_code == 200
    assert response.content.startswith(b"%PDF-1.4")


def test_job_token_cannot_access_another_public_job(client):
    first = _submit_public_png(client)
    second = _submit_public_png(client)
    response = client.get(
        f"/api/v1/jobs/{second['jobId']}",
        headers={"X-Job-Token": first["jobToken"]},
    )
    assert response.status_code == 401


def test_api_key_job_has_no_public_token_and_rejects_job_token(client, api_key):
    response = client.post(
        "/api/v1/convert",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("foto.png", make_png_bytes(), "image/png")},
        data={"target": "pdf"},
    )
    assert response.status_code == 202
    body = response.json()
    assert body.get("jobToken") is None
    rejected = client.get(
        f"/api/v1/jobs/{body['jobId']}",
        headers={"X-Job-Token": "apa-saja"},
    )
    assert rejected.status_code == 401
    # The owner key still works.
    assert (
        client.get(
            f"/api/v1/jobs/{body['jobId']}", headers={"X-API-Key": api_key["key"]}
        ).status_code
        == 200
    )
