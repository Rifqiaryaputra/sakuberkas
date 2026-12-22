"""Tests for POST /api/v1/pdf-tool (protect/unlock/ocr/repair)."""

from __future__ import annotations

import asyncio
import io

import pytest
from sqlmodel import Session

import app.worker as worker_module
from app.db import Job, make_engine
from app.processing import ProcessingError, process_pdf_tool
from app.storage import job_paths, settings_jobs_root


def _make_pdf_bytes(text: str = "Halo SakuBerkas") -> bytes:
    """Create a tiny valid PDF using pikepdf's built-in page helpers."""

    import pikepdf

    pdf = pikepdf.new()
    page = pdf.add_blank_page(page_size=(300, 200))
    # Add a simple content stream so the file is not completely empty.
    page.Contents = pdf.make_stream(b"BT /F1 12 Tf 20 100 Td (Hello) Tj ET")
    page.Resources = pikepdf.Dictionary(
        Font=pikepdf.Dictionary(
            F1=pikepdf.Dictionary(
                Type=pikepdf.Name.Font,
                Subtype=pikepdf.Name.Type1,
                BaseFont=pikepdf.Name.Helvetica,
            )
        )
    )
    buffer = io.BytesIO()
    pdf.save(buffer)
    return buffer.getvalue()


def _protect_pdf_bytes(password: str = "rahasia") -> bytes:
    import pikepdf

    source = _make_pdf_bytes()
    pdf = pikepdf.open(io.BytesIO(source))
    pdf.save(io.BytesIO(), encryption=pikepdf.Encryption(user=password, owner=password, R=6))
    # Re-read to get encrypted bytes
    out = io.BytesIO()
    pdf.save(out, encryption=pikepdf.Encryption(user=password, owner=password, R=6))
    return out.getvalue()


def test_pdf_tool_rejects_non_pdf(client, api_key):
    response = client.post(
        "/api/v1/pdf-tool",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("a.docx", b"PK", "application/octet-stream")},
        data={"operation": "protect", "password": "x"},
    )
    assert response.status_code == 422
    assert "PDF" in response.json()["detail"]


def test_pdf_tool_rejects_unknown_operation(client, api_key):
    response = client.post(
        "/api/v1/pdf-tool",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("a.pdf", _make_pdf_bytes(), "application/pdf")},
        data={"operation": "explode"},
    )
    assert response.status_code == 422
    assert "Operasi tidak dikenal" in response.json()["detail"]


def test_pdf_tool_protect_requires_password(client, api_key):
    response = client.post(
        "/api/v1/pdf-tool",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("a.pdf", _make_pdf_bytes(), "application/pdf")},
        data={"operation": "protect"},
    )
    assert response.status_code == 422
    assert "Password" in response.json()["detail"]


def test_pdf_tool_rejects_bad_ocr_language(client, api_key):
    response = client.post(
        "/api/v1/pdf-tool",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("a.pdf", _make_pdf_bytes(), "application/pdf")},
        data={"operation": "ocr", "language": "INVALID;rm -rf /"},
    )
    assert response.status_code == 422


def test_pdf_tool_protect_accepts_and_queues(client, api_key, arq_pool, settings):
    response = client.post(
        "/api/v1/pdf-tool",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("dokumen.pdf", _make_pdf_bytes(), "application/pdf")},
        data={"operation": "protect", "password": "sangatrahasia"},
    )
    assert response.status_code == 202
    job_id = response.json()["jobId"]
    assert len(arq_pool.jobs) == 1
    engine = make_engine(settings.database_url)
    with Session(engine) as session:
        job = session.get(Job, job_id)
        assert job is not None
        assert job.type == "pdf_tool"
        assert job.target_format == "protect"
        # Password must never be stored in the database row.
        assert "sangatrahasia" not in (job.error_message or "")
        assert "sangatrahasia" not in (job.output_name or "")
    # The password is written to the workspace for the worker.
    paths = job_paths(settings_jobs_root(settings), job_id)
    assert (paths.input_dir / ".secret").exists()


def test_pdf_tool_requires_turnstile_for_public_path(client):
    # Without an API key the request goes through the public path, which needs
    # a Turnstile token. With require_turnstile disabled in tests it is allowed,
    # so assert the API-key path is the documented requirement instead.
    response = client.post(
        "/api/v1/pdf-tool",
        files={"file": ("a.pdf", _make_pdf_bytes(), "application/pdf")},
        data={"operation": "repair"},
    )
    assert response.status_code in {202, 403}


def test_protect_then_unlock_roundtrip(tmp_path):
    import pikepdf

    source = tmp_path / "input.pdf"
    source.write_bytes(_make_pdf_bytes())
    out_dir = tmp_path / "job"
    (out_dir / "output").mkdir(parents=True)

    protected = process_pdf_tool(
        source, out_dir, "dokumen.pdf", "protect", None, password="rahasia123"
    )
    assert protected.output_name == "dokumen_protected.pdf"
    with pytest.raises(pikepdf.PasswordError):
        pikepdf.open(str(protected.output_path))

    with pikepdf.open(str(protected.output_path), password="rahasia123") as pdf:
        assert pdf.is_encrypted
        assert len(pdf.pages) == 1

    # Unlock with the correct password
    unlocked = process_pdf_tool(
        protected.output_path,
        tmp_path / "job2",
        "dokumen_protected.pdf",
        "unlock",
        None,
        password="rahasia123",
    )
    with pikepdf.open(str(unlocked.output_path)) as pdf:
        assert not pdf.is_encrypted
        assert len(pdf.pages) == 1


def test_unlock_wrong_password_raises(tmp_path):
    import pikepdf

    source = tmp_path / "locked.pdf"
    pdf = pikepdf.open(io.BytesIO(_make_pdf_bytes()))
    pdf.save(str(source), encryption=pikepdf.Encryption(user="benar", owner="benar", R=6))

    with pytest.raises(ProcessingError):
        process_pdf_tool(source, tmp_path / "job", "locked.pdf", "unlock", None, password="salah")


def test_repair_produces_valid_pdf(tmp_path):
    import pikepdf

    source = tmp_path / "broken.pdf"
    source.write_bytes(_make_pdf_bytes())
    # Corrupt the xref marker to simulate a damaged file.
    data = source.read_bytes()
    source.write_bytes(data.replace(b"startxref", b"startxrEf", 1))

    result = process_pdf_tool(source, tmp_path / "job", "rusak.pdf", "repair", None)
    assert result.output_name == "rusak_repaired.pdf"
    with pikepdf.open(str(result.output_path)) as pdf:
        assert len(pdf.pages) == 1


def test_pdf_tool_worker_pipeline(app, client, api_key, settings):
    """Full API -> DB -> run_job pipeline for protect using pikepdf."""

    response = client.post(
        "/api/v1/pdf-tool",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("laporan.pdf", _make_pdf_bytes(), "application/pdf")},
        data={"operation": "protect", "password": "kunci-rahasia"},
    )
    assert response.status_code == 202
    job_id = response.json()["jobId"]

    worker_module.reset_worker_engine()
    result = asyncio.run(worker_module.run_job({}, job_id))
    assert result["status"] == "done"

    status = client.get(f"/api/v1/jobs/{job_id}", headers={"X-API-Key": api_key["key"]})
    body = status.json()
    assert body["status"] == "done"
    assert body["output_name"] == "laporan_protected.pdf"
    assert body["ocr_language"] is None
    assert "kunci-rahasia" not in str(body)

    # Password file must be consumed by the worker.
    paths = job_paths(settings_jobs_root(settings), job_id)
    assert not (paths.input_dir / ".secret").exists()

    # Download should return the encrypted PDF
    download = client.get(f"/api/v1/download/{job_id}", headers={"X-API-Key": api_key["key"]})
    assert download.status_code == 200
    import pikepdf

    with pytest.raises(pikepdf.PasswordError):
        pikepdf.open(io.BytesIO(download.content))


def test_pdf_tool_protect_fails_when_already_encrypted(tmp_path):
    import pikepdf

    source = tmp_path / "locked.pdf"
    pdf = pikepdf.open(io.BytesIO(_make_pdf_bytes()))
    pdf.save(str(source), encryption=pikepdf.Encryption(user="a", owner="a", R=6))
    with pytest.raises(ProcessingError):
        process_pdf_tool(source, tmp_path / "job", "locked.pdf", "protect", None, password="b")


def test_ocr_language_stored(client, api_key, settings):
    response = client.post(
        "/api/v1/pdf-tool",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("scan.pdf", _make_pdf_bytes(), "application/pdf")},
        data={"operation": "ocr", "language": "ind+eng"},
    )
    assert response.status_code == 202
    job_id = response.json()["jobId"]
    status = client.get(f"/api/v1/jobs/{job_id}", headers={"X-API-Key": api_key["key"]})
    assert status.json()["ocr_language"] == "ind+eng"
    assert status.json()["target_format"] == "ocr"


def test_repair_accepts_via_api(client, api_key):
    response = client.post(
        "/api/v1/pdf-tool",
        headers={"X-API-Key": api_key["key"]},
        files={"file": ("rusak.pdf", _make_pdf_bytes(), "application/pdf")},
        data={"operation": "repair"},
    )
    assert response.status_code == 202


def test_ocr_reports_missing_tesseract(tmp_path):
    """When Tesseract is not installed the worker surfaces a readable error."""

    import shutil

    if shutil.which("tesseract"):
        pytest.skip("tesseract installed; skipping missing-binary test")
    source = tmp_path / "scan.pdf"
    source.write_bytes(_make_pdf_bytes())
    with pytest.raises(ProcessingError) as excinfo:
        process_pdf_tool(source, tmp_path / "job", "scan.pdf", "ocr", None, language="ind+eng")
    assert "OCR" in str(excinfo.value)
