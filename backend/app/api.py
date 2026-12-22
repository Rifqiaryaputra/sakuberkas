"""API routers for SakuBerkas (Phase 4 MVP)."""

from __future__ import annotations

import asyncio
import logging
import re
import secrets

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlmodel import Session

from app.auth import AuthContext, enforce_request_limits, require_job_access
from app.db import Job, UsageLog, utcnow
from app.deps import RedisDep, SessionDep, StateDep
from app.formats import (
    ALLOWED_EXTENSIONS,
    COMPRESSION_LEVELS,
    PDF_TOOL_OPERATIONS,
    compression_supported,
    is_conversion_allowed,
    normalize_level,
    normalize_target,
    pdf_tool_supported,
    supported_targets_for,
)
from app.queue import enqueue_job
from app.schemas import HealthResponse, JobAcceptedResponse, JobStatusResponse, QueueInfo
from app.security import hash_api_key, increment_monthly_usage
from app.storage import (
    ensure_job_dirs,
    input_path_with_ext,
    job_paths,
    new_job_id,
    safe_filename,
    settings_jobs_root,
    write_job_password,
)

logger = logging.getLogger("sakuberkas.api")

router = APIRouter(prefix="/api/v1", tags=["jobs"])
public_router = APIRouter(prefix="/api/v1", tags=["meta"])

CHUNK_SIZE = 1024 * 1024

# Plain HTTP codes (Starlette renamed these constants across versions).
STATUS_422 = 422  # Unprocessable Content
STATUS_413 = 413  # Content Too Large

# OCRmyPDF language specifier, e.g. "ind+eng".
_OCR_LANGUAGE_RE = re.compile(r"^[a-z]{3}(\+[a-z]{3}){0,3}$")


def _queue_info(settings) -> QueueInfo:
    """Placeholder; the real async snapshot is filled by the caller."""

    return QueueInfo(active_jobs=0, max_jobs=settings.arq_max_jobs, waiting=0)


async def get_queue_info(redis_client, settings) -> QueueInfo:
    """Best-effort queue snapshot from Redis using the shared client."""

    info = QueueInfo(active_jobs=0, max_jobs=settings.arq_max_jobs, waiting=0)
    try:
        active, waiting = await asyncio.gather(
            redis_client.zcard("arq:in-progress"),
            redis_client.zcard(settings.arq_queue_name),
        )
        info.active_jobs = int(active)
        info.waiting = int(waiting)
    except Exception:  # pragma: no cover - Redis unavailable
        pass
    return info


def _validate_extension(filename: str, settings) -> str:
    extension = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension not in settings.allowed_extensions or extension not in ALLOWED_EXTENSIONS:
        allowed = ", ".join(sorted(ALLOWED_EXTENSIONS))
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Tipe file tidak didukung. Format yang diterima: {allowed}.",
        )
    return extension


async def _save_upload(upload: UploadFile, destination, max_bytes: int) -> int:
    """Stream the upload to disk with a hard byte cap (50 MB by default)."""

    total = 0
    destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        with destination.open("wb") as sink:
            while True:
                chunk = await upload.read(CHUNK_SIZE)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise HTTPException(
                        status_code=STATUS_413,
                        detail=f"Ukuran file melebihi batas {max_bytes // (1024 * 1024)} MB.",
                    )
                sink.write(chunk)
    except HTTPException:
        destination.unlink(missing_ok=True)
        raise
    except Exception as exc:  # pragma: no cover - IO failure
        destination.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Gagal menyimpan file unggahan.") from exc
    if total == 0:
        destination.unlink(missing_ok=True)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File kosong.")
    return total


def _record_usage(
    session: Session,
    auth: AuthContext,
    endpoint: str,
    job_id: str | None,
    success: bool = True,
) -> None:
    session.add(
        UsageLog(
            api_key_id=auth.api_key.id if auth.api_key else None,
            client_ip=auth.client_ip,
            endpoint=endpoint,
            job_id=job_id,
            success=success,
        )
    )
    session.commit()


async def _accept_job(
    *,
    state,
    session: Session,
    redis,
    auth: AuthContext,
    endpoint: str,
    job: Job,
) -> JobAcceptedResponse:
    settings = state.settings
    job_token: str | None = None
    if auth.api_key is None:
        # Public web job: issue an opaque token so the browser can poll and
        # download without an API key. Only the hash is stored.
        job_token = secrets.token_urlsafe(32)
        job.public_token_hash = hash_api_key(job_token)
    session.add(job)
    session.commit()
    _record_usage(session, auth, endpoint, job.id, success=True)
    if auth.api_key is not None:
        await increment_monthly_usage(redis, auth.api_key.id)
    try:
        await enqueue_job(settings, "run_job", job.id)
    except Exception as exc:  # pragma: no cover - Redis failure
        logger.error("failed to enqueue job %s: %s", job.id, type(exc).__name__)
        job.status = "failed"
        job.error_message = "Antrean job tidak tersedia"
        job.finished_at = utcnow()
        session.add(job)
        session.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Antrean job sedang tidak tersedia. Coba lagi sebentar.",
        ) from exc
    logger.info(
        "job accepted id=%s type=%s key_id=%s ip=%s",
        job.id,
        job.type,
        auth.api_key.id if auth.api_key else None,
        auth.client_ip,
    )
    return JobAcceptedResponse(
        jobId=job.id,
        jobToken=job_token,
        queue=await get_queue_info(redis, settings),
        message="Job masuk antrean. Pantau status lewat GET /api/v1/jobs/{id}.",
    )


@router.post(
    "/convert",
    response_model=JobAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Konversi Office ↔ PDF, gambar → PDF, PDF → gambar/Markdown",
)
async def convert_endpoint(
    file: UploadFile = File(..., description="File yang akan dikonversi (maks 50 MB)"),
    target: str = Form(..., description="Format tujuan: pdf, docx, xlsx, jpg, png, md"),
    auth: AuthContext = Depends(enforce_request_limits),
    state: StateDep = None,  # type: ignore[assignment]
    session: SessionDep = None,  # type: ignore[assignment]
    redis: RedisDep = None,  # type: ignore[assignment]
) -> JobAcceptedResponse:
    settings = state.settings
    original_name = safe_filename(file.filename or "file")
    extension = _validate_extension(original_name, settings)
    target_normalized = normalize_target(target)
    if not is_conversion_allowed(extension, target_normalized):
        supported = supported_targets_for(extension)
        raise HTTPException(
            status_code=STATUS_422,
            detail=(
                f"Konversi {extension} ke .{target_normalized} tidak didukung. "
                f"Target yang tersedia: {', '.join(supported) or '-'}."
            ),
        )

    job_id = new_job_id()
    paths = job_paths(settings_jobs_root(settings), job_id)
    ensure_job_dirs(paths)
    destination = input_path_with_ext(paths, original_name)
    size = await _save_upload(file, destination, settings.max_upload_bytes)

    job = Job(
        id=job_id,
        type="convert",
        status="queued",
        api_key_id=auth.api_key.id if auth.api_key else None,
        client_ip=auth.client_ip,
        input_name=original_name,
        input_size=size,
        input_ext=extension,
        target_format=target_normalized,
    )
    return await _accept_job(
        state=state,
        session=session,
        redis=redis,
        auth=auth,
        endpoint="convert",
        job=job,
    )


@router.post(
    "/compress",
    response_model=JobAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Kompresi PDF (Ghostscript) atau Office (gambar di */media/ saja)",
)
async def compress_endpoint(
    file: UploadFile = File(..., description="File PDF atau Office (maks 50 MB)"),
    level: str = Form("medium", description="Level kompresi: light, medium, maximum"),
    auth: AuthContext = Depends(enforce_request_limits),
    state: StateDep = None,  # type: ignore[assignment]
    session: SessionDep = None,  # type: ignore[assignment]
    redis: RedisDep = None,  # type: ignore[assignment]
) -> JobAcceptedResponse:
    settings = state.settings
    original_name = safe_filename(file.filename or "file")
    extension = _validate_extension(original_name, settings)
    if not compression_supported(extension):
        raise HTTPException(
            status_code=STATUS_422,
            detail=(
                f"Kompresi tidak didukung untuk {extension}. "
                "Format yang bisa dikompres: PDF, DOCX, XLSX, PPTX, DOC, XLS, PPT."
            ),
        )
    normalized_level = normalize_level(level)
    if normalized_level not in COMPRESSION_LEVELS:
        raise HTTPException(
            status_code=STATUS_422,
            detail=(
                f"Level kompresi tidak dikenal. Pilih salah satu: {', '.join(COMPRESSION_LEVELS)}."
            ),
        )

    job_id = new_job_id()
    paths = job_paths(settings_jobs_root(settings), job_id)
    ensure_job_dirs(paths)
    destination = input_path_with_ext(paths, original_name)
    size = await _save_upload(file, destination, settings.max_upload_bytes)

    job = Job(
        id=job_id,
        type="compress",
        status="queued",
        api_key_id=auth.api_key.id if auth.api_key else None,
        client_ip=auth.client_ip,
        input_name=original_name,
        input_size=size,
        input_ext=extension,
        compression_level=normalized_level,
    )
    return await _accept_job(
        state=state,
        session=session,
        redis=redis,
        auth=auth,
        endpoint="compress",
        job=job,
    )


@router.post(
    "/pdf-tool",
    response_model=JobAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Optimasi & Keamanan PDF (protect/unlock/ocr/repair)",
)
async def pdf_tool_endpoint(
    file: UploadFile = File(..., description="File PDF (maks 50 MB)"),
    operation: str = Form(..., description="Operasi: protect, unlock, ocr, repair"),
    password: str | None = Form(default=None, description="Password untuk protect/unlock"),
    language: str | None = Form(default=None, description="Bahasa OCR, default ind+eng"),
    auth: AuthContext = Depends(enforce_request_limits),
    state: StateDep = None,  # type: ignore[assignment]
    session: SessionDep = None,  # type: ignore[assignment]
    redis: RedisDep = None,  # type: ignore[assignment]
) -> JobAcceptedResponse:
    settings = state.settings
    original_name = safe_filename(file.filename or "file")
    extension = _validate_extension(original_name, settings)
    if not pdf_tool_supported(extension):
        raise HTTPException(
            status_code=STATUS_422,
            detail=f"Operasi {operation} hanya didukung untuk file PDF.",
        )
    normalized_operation = operation.strip().lower()
    if normalized_operation not in PDF_TOOL_OPERATIONS:
        raise HTTPException(
            status_code=STATUS_422,
            detail=(f"Operasi tidak dikenal. Pilih salah satu: {', '.join(PDF_TOOL_OPERATIONS)}."),
        )
    if normalized_operation == "protect" and not (password or "").strip():
        raise HTTPException(
            status_code=STATUS_422,
            detail="Password wajib diisi untuk proteksi PDF.",
        )
    if normalized_operation == "ocr" and language and not _OCR_LANGUAGE_RE.match(language):
        raise HTTPException(
            status_code=STATUS_422,
            detail="Format bahasa OCR tidak valid (contoh: ind+eng).",
        )

    job_id = new_job_id()
    paths = job_paths(settings_jobs_root(settings), job_id)
    ensure_job_dirs(paths)
    destination = input_path_with_ext(paths, original_name)
    size = await _save_upload(file, destination, settings.max_upload_bytes)
    if normalized_operation in {"protect", "unlock"} and password:
        write_job_password(paths, password)

    job = Job(
        id=job_id,
        type="pdf_tool",
        status="queued",
        api_key_id=auth.api_key.id if auth.api_key else None,
        client_ip=auth.client_ip,
        input_name=original_name,
        input_size=size,
        input_ext=extension,
        target_format=normalized_operation,
        ocr_language=(language or "ind+eng").strip() if normalized_operation == "ocr" else None,
    )
    return await _accept_job(
        state=state,
        session=session,
        redis=redis,
        auth=auth,
        endpoint="pdf_tool",
        job=job,
    )


def _job_response(job: Job) -> JobStatusResponse:
    download_url = f"/api/v1/download/{job.id}" if job.status == "done" else None
    return JobStatusResponse(
        id=job.id,
        type=job.type,
        status=job.status,  # type: ignore[arg-type]
        input_name=job.input_name,
        input_size=job.input_size,
        target_format=job.target_format,
        compression_level=job.compression_level,
        ocr_language=job.ocr_language,
        output_name=job.output_name,
        output_size=job.output_size,
        error=job.error_message,
        created_at=job.created_at,
        started_at=job.started_at,
        finished_at=job.finished_at,
        expires_at=job.expires_at,
        download_url=download_url,
    )


@router.get(
    "/jobs/{job_id}",
    response_model=JobStatusResponse,
    summary="Status job (queued, processing, done, failed)",
)
async def get_job(
    job_id: str,
    session: SessionDep,
    auth: AuthContext = Depends(require_job_access),
) -> JobStatusResponse:
    job = session.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job tidak ditemukan.")
    if job.api_key_id is not None and (auth.api_key is None or job.api_key_id != auth.api_key.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job tidak ditemukan.")
    return _job_response(job)


@router.get("/download/{job_id}", summary="Unduh hasil job yang sudah selesai")
async def download_job(
    job_id: str,
    state: StateDep,
    session: SessionDep,
    auth: AuthContext = Depends(require_job_access),
):
    job = session.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job tidak ditemukan.")
    if job.api_key_id is not None and (auth.api_key is None or job.api_key_id != auth.api_key.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job tidak ditemukan.")
    if job.status != "done":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Job belum selesai (status: {job.status}).",
        )
    paths = job_paths(settings_jobs_root(state.settings), job_id)
    output_file = paths.find_output() if paths.output_dir.exists() else None
    if output_file is None:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="File hasil sudah dihapus otomatis.",
        )
    download_name = job.output_name or output_file.name
    return FileResponse(
        path=output_file,
        filename=download_name,
        media_type="application/octet-stream",
        headers={"Cache-Control": "no-store"},
    )


@public_router.get("/health", response_model=HealthResponse, summary="Health check")
async def health(state: StateDep) -> HealthResponse:
    settings = state.settings
    return HealthResponse(
        status="ok",
        version=settings.app_version,
        queue=await get_queue_info(state.redis, settings),
    )
