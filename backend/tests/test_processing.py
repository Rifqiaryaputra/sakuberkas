"""End-to-end worker pipeline tests.

LibreOffice and Ghostscript are probed at runtime; tests exercise the full
pipeline with the real binaries when available and fall back to isolated unit
tests for the Python-only converters (Pillow, openpyxl, pdfplumber, pdf2docx)
that do not need external tools.
"""

from __future__ import annotations

import asyncio
import io
import os
import shutil
import zipfile
from pathlib import Path

import pytest
from PIL import Image
from sqlmodel import Session

import app.worker as worker_module
from app.config import Settings
from app.db import Job, make_engine, utcnow
from app.formats import is_conversion_allowed, normalize_level, supported_targets_for
from app.processing import (
    ProcessingError,
    compress_office_document,
    image_to_pdf,
    pdf_to_markdown,
    pdf_to_xlsx,
    process_compress,
    process_convert,
)
from app.storage import job_paths, settings_jobs_root
from tests.conftest import make_docx_bytes, make_docx_with_media, make_png_bytes


def _find_libreoffice() -> str:
    for candidate in (
        "soffice",
        r"C:\Tools\lo258\program\soffice.com",
        "/usr/bin/soffice",
        "/usr/lib/libreoffice/program/soffice",
    ):
        if candidate == "soffice":
            resolved = shutil.which("soffice")
            if resolved:
                return resolved
            continue
        if Path(candidate).exists():
            return candidate
    return "soffice"


def _find_ghostscript() -> str:
    for candidate in (
        "gs",
        r"C:\Tools\gs\bin\gswin64c.exe",
        "/usr/bin/gs",
    ):
        if candidate == "gs":
            resolved = shutil.which("gs")
            if resolved:
                return resolved
            continue
        if Path(candidate).exists():
            return candidate
    return "gs"


def _binary_available(binary: str) -> bool:
    if os.path.sep in binary or (os.path.altsep and os.path.altsep in binary):
        return Path(binary).exists()
    return shutil.which(binary) is not None


LIBREOFFICE_BIN = os.environ.get("SAKUBERKAS_LIBREOFFICE_BIN") or _find_libreoffice()
GHOSTSCRIPT_BIN = os.environ.get("SAKUBERKAS_GHOSTSCRIPT_BIN") or _find_ghostscript()
HAS_LIBREOFFICE = _binary_available(LIBREOFFICE_BIN)
HAS_GHOSTSCRIPT = _binary_available(GHOSTSCRIPT_BIN)


def test_format_matrix():
    assert is_conversion_allowed(".docx", "pdf")
    assert is_conversion_allowed(".xlsx", "pdf")
    assert is_conversion_allowed(".pptx", "pdf")
    assert is_conversion_allowed(".doc", "pdf")
    assert is_conversion_allowed(".pdf", "docx")
    assert is_conversion_allowed(".pdf", "xlsx")
    assert is_conversion_allowed(".jpg", "pdf")
    assert is_conversion_allowed(".webp", "pdf")
    assert is_conversion_allowed(".pdf", "png")
    assert is_conversion_allowed(".pdf", "md")
    assert not is_conversion_allowed(".docx", "docx")
    assert not is_conversion_allowed(".txt", "pdf")
    assert supported_targets_for(".docx") == ["pdf"]
    assert normalize_level("Sedang") == "medium"
    assert normalize_level("Ringan") == "light"
    assert normalize_level("Maksimal") == "maximum"


def test_image_to_pdf(tmp_path):
    source = tmp_path / "foto.png"
    source.write_bytes(make_png_bytes())
    output = image_to_pdf(source, tmp_path / "foto.pdf")
    assert output.exists()
    assert output.read_bytes().startswith(b"%PDF")


def test_office_compression_only_images(tmp_path):
    source = tmp_path / "doc.docx"
    source.write_bytes(make_docx_with_media())
    destination = tmp_path / "doc_compressed.docx"
    compress_office_document(source, destination, "maximum")

    with zipfile.ZipFile(source) as before, zipfile.ZipFile(destination) as after:
        # Text/XML members must be byte-identical.
        assert before.read("word/document.xml") == after.read("word/document.xml")
        original_size = len(before.read("word/media/image1.jpg"))
        compressed_size = len(after.read("word/media/image1.jpg"))
    assert compressed_size < original_size


def test_compress_pdf_with_ghostscript(tmp_path):
    if not HAS_GHOSTSCRIPT:
        pytest.skip("Ghostscript binary not installed")
    source = tmp_path / "sample.pdf"
    source.write_bytes(_make_pdf_bytes())
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'x.db'}",
        redis_url="redis://localhost:6399/15",
        jobs_root=tmp_path / "jobs",
        ghostscript_bin=GHOSTSCRIPT_BIN,
    )
    result = process_compress(source, tmp_path / "job", "sample.pdf", "medium", settings)
    assert result.output_name == "sample_compressed.pdf"
    assert result.output_path.exists()
    assert result.output_path.read_bytes().startswith(b"%PDF")


def test_docx_to_pdf_with_libreoffice(tmp_path):
    if not HAS_LIBREOFFICE:
        pytest.skip("LibreOffice binary not installed")
    source = tmp_path / "input.docx"
    source.write_bytes(make_docx_bytes())
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'x.db'}",
        redis_url="redis://localhost:6399/15",
        jobs_root=tmp_path / "jobs",
        libreoffice_bin=LIBREOFFICE_BIN,
        subprocess_timeout_seconds=120,
    )
    result = process_convert(source, tmp_path / "job", "laporan.docx", "pdf", settings)
    assert result.output_name == "laporan.pdf"
    assert result.output_path.read_bytes().startswith(b"%PDF")


def _make_pdf_bytes() -> bytes:
    buffer = io.BytesIO()
    # Use Pillow's PDF writer for a minimal valid PDF.
    Image.new("RGB", (200, 200), (255, 255, 255)).save(buffer, format="PDF")
    return buffer.getvalue()


def test_pdf_to_markdown_and_xlsx(tmp_path):
    source = tmp_path / "sample.pdf"
    source.write_bytes(_make_pdf_bytes())
    md = pdf_to_markdown(source, tmp_path / "sample.md")
    assert md.read_text(encoding="utf-8").startswith("# sample")
    xlsx = pdf_to_xlsx(source, tmp_path / "sample.xlsx")
    assert xlsx.exists()
    from openpyxl import load_workbook

    workbook = load_workbook(xlsx)
    assert workbook.sheetnames


def test_worker_run_job_convert_pipeline(tmp_path, monkeypatch):
    if not HAS_LIBREOFFICE:
        pytest.skip("LibreOffice binary not installed")
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'worker.db'}",
        redis_url="redis://localhost:6399/15",
        jobs_root=tmp_path / "jobs",
        require_turnstile=False,
        libreoffice_bin=LIBREOFFICE_BIN,
        subprocess_timeout_seconds=120,
    )
    worker_module.reset_worker_engine()
    monkeypatch.setattr(worker_module, "get_settings", lambda: settings)
    engine = make_engine(settings.database_url)
    from sqlmodel import SQLModel

    SQLModel.metadata.create_all(engine)
    job_id = "worker-convert"
    paths = job_paths(settings_jobs_root(settings), job_id)
    paths.input_dir.mkdir(parents=True)
    paths.output_dir.mkdir(parents=True)
    (paths.input_dir / "input.docx").write_bytes(make_docx_bytes())
    with Session(engine) as session:
        session.add(
            Job(
                id=job_id,
                type="convert",
                status="queued",
                input_name="laporan.docx",
                input_size=1,
                input_ext=".docx",
                target_format="pdf",
                created_at=utcnow(),
            )
        )
        session.commit()

    result = asyncio.run(worker_module.run_job({}, job_id))
    assert result["status"] == "done"
    with Session(engine) as session:
        job = session.get(Job, job_id)
        assert job.status == "done"
        assert job.output_name == "laporan.pdf"
        assert job.finished_at is not None
    assert (paths.output_dir / "laporan.pdf").read_bytes().startswith(b"%PDF")
    worker_module.reset_worker_engine()


def test_worker_run_job_marks_failed_when_workspace_missing(tmp_path, monkeypatch):
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'worker.db'}",
        redis_url="redis://localhost:6399/15",
        jobs_root=tmp_path / "jobs",
        require_turnstile=False,
    )
    worker_module.reset_worker_engine()
    monkeypatch.setattr(worker_module, "get_settings", lambda: settings)
    engine = make_engine(settings.database_url)
    from sqlmodel import SQLModel

    SQLModel.metadata.create_all(engine)
    job_id = "missing-workspace"
    with Session(engine) as session:
        session.add(
            Job(
                id=job_id,
                type="convert",
                status="queued",
                input_name="laporan.docx",
                input_size=1,
                input_ext=".docx",
                target_format="pdf",
                created_at=utcnow(),
            )
        )
        session.commit()
    result = asyncio.run(worker_module.run_job({}, job_id))
    assert result["status"] == "failed"
    with Session(engine) as session:
        assert session.get(Job, job_id).status == "failed"
    worker_module.reset_worker_engine()


def test_worker_run_job_failed_conversion(tmp_path, monkeypatch):
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'worker.db'}",
        redis_url="redis://localhost:6399/15",
        jobs_root=tmp_path / "jobs",
        require_turnstile=False,
    )
    worker_module.reset_worker_engine()
    monkeypatch.setattr(worker_module, "get_settings", lambda: settings)
    engine = make_engine(settings.database_url)
    from sqlmodel import SQLModel

    SQLModel.metadata.create_all(engine)
    job_id = "bad-file"
    paths = job_paths(settings_jobs_root(settings), job_id)
    paths.input_dir.mkdir(parents=True)
    paths.output_dir.mkdir(parents=True)
    (paths.input_dir / "input.docx").write_bytes(b"not-a-docx")
    with Session(engine) as session:
        session.add(
            Job(
                id=job_id,
                type="convert",
                status="queued",
                input_name="bad.docx",
                input_size=1,
                input_ext=".docx",
                target_format="pdf",
                created_at=utcnow(),
            )
        )
        session.commit()

    def _boom(*args, **kwargs):
        raise ProcessingError("simulated engine failure")

    monkeypatch.setattr(worker_module, "process_convert", _boom)
    result = asyncio.run(worker_module.run_job({}, job_id))
    assert result["status"] == "failed"
    with Session(engine) as session:
        job = session.get(Job, job_id)
        assert job.status == "failed"
        assert job.error_message == "simulated engine failure"
        assert job.finished_at is not None
    worker_module.reset_worker_engine()
