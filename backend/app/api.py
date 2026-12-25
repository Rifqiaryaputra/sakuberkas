"""API routers for SakuBerkas (Phase 4 MVP)."""

from __future__ import annotations

import asyncio
import logging
import re
import secrets

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlmodel import Session

from app.auth import (
    AuthContext,
    enforce_rembg_limits,
    enforce_request_limits,
    enforce_upload_limits,
    rate_limit_scope,
    require_job_access,
)
from app.db import Job, UsageLog, utcnow
from app.deps import RedisDep, SessionDep, StateDep
from app.formats import (
    ALLOWED_EXTENSIONS,
    COMPRESSION_LEVELS,
    PDF_TOOL_OPERATIONS,
    compression_supported,
    is_conversion_allowed,
    magic_bytes_match,
    normalize_level,
    normalize_target,
    pdf_tool_supported,
    supported_targets_for,
)
from app.queue import enqueue_job
from app.schemas import (
    AiResponse,
    AiSummarizeRequest,
    AiTranslateRequest,
    HealthResponse,
    JobAcceptedResponse,
    JobStatusResponse,
    PdfAiRequest,
    QueueInfo,
)
from app.security import hash_api_key, increment_monthly_usage, sliding_window_hit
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


def _verify_upload_magic(destination, extension: str) -> None:
    """Reject files whose bytes do not match the claimed extension."""

    try:
        with destination.open("rb") as source:
            header = source.read(16)
    except OSError as exc:  # pragma: no cover - IO failure
        destination.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Gagal membaca file unggahan.") from exc
    if not magic_bytes_match(extension, header):
        destination.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=(
                f"Konten file tidak sesuai dengan ekstensi {extension}. "
                "Pastikan file asli dan tidak rusak."
            ),
        )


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
    auth: AuthContext = Depends(enforce_upload_limits),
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
    _verify_upload_magic(destination, extension)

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
    auth: AuthContext = Depends(enforce_upload_limits),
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
    _verify_upload_magic(destination, extension)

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
    auth: AuthContext = Depends(enforce_upload_limits),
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
    _verify_upload_magic(destination, extension)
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


GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
AI_TARGET_LANGS = {
    "Bahasa Indonesia": "Bahasa Indonesia",
    "English": "English",
    "Japanese": "Japanese (日本語)",
    "Arabic": "Arabic (العربية)",
}


def _validate_ai_text(text: str, settings) -> str:
    cleaned = (text or "").strip()
    if not cleaned:
        raise HTTPException(
            status_code=STATUS_422,
            detail="Teks dokumen kosong. Pastikan PDF memiliki teks yang bisa dibaca.",
        )
    if len(cleaned) > settings.ai_max_input_chars:
        raise HTTPException(
            status_code=STATUS_422,
            detail=(
                f"Teks terlalu panjang (maksimal {settings.ai_max_input_chars:,} karakter)."
                .replace(",", ".")
            ),
        )
    return cleaned


async def _enforce_ai_rate_limit(redis, auth: AuthContext, settings) -> None:
    scope = rate_limit_scope(auth)
    minute_allowed, _ = await sliding_window_hit(
        redis,
        f"sakuberkas:ratelimit:ai:minute:{scope}",
        settings.ai_rate_limit_per_min,
        60,
    )
    if not minute_allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Batas permintaan AI per menit tercapai "
                f"({settings.ai_rate_limit_per_min} permintaan/menit). Coba lagi sebentar."
            ),
            headers={"Retry-After": "60", "X-RateLimit-Remaining": "0"},
        )
    allowed, _remaining = await sliding_window_hit(
        redis,
        f"sakuberkas:ratelimit:ai:{scope}",
        settings.ai_rate_limit_per_hour,
        3600,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Batas permintaan AI tercapai "
                f"({settings.ai_rate_limit_per_hour} permintaan/jam). Coba lagi nanti."
            ),
            headers={"Retry-After": "3600", "X-RateLimit-Remaining": "0"},
        )


async def _generate_gemini(prompt: str, settings) -> str:
    api_key = (settings.gemini_api_key or "").strip()
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Layanan AI belum dikonfigurasi. Set GEMINI_API_KEY di .env backend.",
        )
    model = (settings.gemini_model or "gemini-3-flash-preview").strip()
    url = GEMINI_ENDPOINT.format(model=model)
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.3},
    }
    try:
        async with httpx.AsyncClient(timeout=settings.ai_timeout_seconds) as client:
            response = await client.post(
                url,
                params={"key": api_key},
                json=payload,
                headers={"Content-Type": "application/json"},
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Permintaan ke Gemini AI melebihi batas waktu. Coba lagi.",
        ) from exc
    except httpx.HTTPError as exc:
        logger.warning("gemini request failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Gagal terhubung ke layanan Gemini AI.",
        ) from exc

    if response.status_code == 429:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Kuota Gemini AI sedang penuh. Coba lagi beberapa saat.",
            headers={"Retry-After": "60"},
        )
    if response.status_code >= 400:
        logger.warning("gemini error status=%s", response.status_code)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Layanan Gemini AI menolak permintaan. Coba lagi nanti.",
        )
    try:
        data = response.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"]
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Respons Gemini AI tidak dapat dibaca.",
        ) from exc
    result = str(text).strip()
    if not result:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Gemini AI mengembalikan hasil kosong.",
        )
    return result


async def _summarize_text(text: str, language: str, redis, auth, settings) -> AiResponse:
    cleaned = _validate_ai_text(text, settings)
    await _enforce_ai_rate_limit(redis, auth, settings)
    lang = (language or "Bahasa Indonesia").strip()[:40] or "Bahasa Indonesia"
    prompt = (
        f"Ringkas isi dokumen berikut dalam {lang} secara terstruktur "
        "(Ringkasan Singkat + Poin-Poin Utama):\n\n"
        f"{cleaned}"
    )
    result = await _generate_gemini(prompt, settings)
    return AiResponse(result=result, model=settings.gemini_model)


async def _translate_text(text: str, target_lang: str, redis, auth, settings) -> AiResponse:
    cleaned = _validate_ai_text(text, settings)
    await _enforce_ai_rate_limit(redis, auth, settings)
    target = AI_TARGET_LANGS.get(target_lang, (target_lang or "English").strip()[:40])
    if not target:
        target = "English"
    prompt = (
        f"Terjemahkan teks dokumen berikut ke dalam {target} dengan tetap menjaga "
        "kerapian struktur dan penomoran halaman:\n\n"
        f"{cleaned}"
    )
    result = await _generate_gemini(prompt, settings)
    return AiResponse(result=result, model=settings.gemini_model)


@router.post("/ai/summarize", response_model=AiResponse, summary="Ringkas teks PDF via Gemini AI")
async def ai_summarize_endpoint(
    payload: AiSummarizeRequest,
    auth: AuthContext = Depends(enforce_request_limits),
    state: StateDep = None,  # type: ignore[assignment]
    redis: RedisDep = None,  # type: ignore[assignment]
) -> AiResponse:
    return await _summarize_text(
        payload.text, payload.language, redis, auth, state.settings
    )


@router.post(
    "/ai/translate",
    response_model=AiResponse,
    summary="Terjemahkan teks PDF via Gemini AI",
)
async def ai_translate_endpoint(
    payload: AiTranslateRequest,
    auth: AuthContext = Depends(enforce_request_limits),
    state: StateDep = None,  # type: ignore[assignment]
    redis: RedisDep = None,  # type: ignore[assignment]
) -> AiResponse:
    return await _translate_text(
        payload.text, payload.target_lang, redis, auth, state.settings
    )


@router.post("/pdf/ai", response_model=AiResponse, summary="PDF Intelligence (summarize/translate)")
async def pdf_ai_endpoint(
    payload: PdfAiRequest,
    auth: AuthContext = Depends(enforce_request_limits),
    state: StateDep = None,  # type: ignore[assignment]
    redis: RedisDep = None,  # type: ignore[assignment]
) -> AiResponse:
    if payload.action == "translate":
        return await _translate_text(
            payload.text, payload.target_lang, redis, auth, state.settings
        )
    return await _summarize_text(
        payload.text, "Bahasa Indonesia", redis, auth, state.settings
    )


@router.post(
    "/photo/remove-bg",
    response_model=JobAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Hapus latar foto pas foto (rembg via ARQ worker)",
)
async def remove_bg_endpoint(
    file: UploadFile = File(..., description="File gambar JPG/PNG/WebP (maks 50 MB)"),
    auth: AuthContext = Depends(enforce_rembg_limits),
    state: StateDep = None,  # type: ignore[assignment]
    session: SessionDep = None,  # type: ignore[assignment]
    redis: RedisDep = None,  # type: ignore[assignment]
) -> JobAcceptedResponse:
    settings = state.settings
    original_name = safe_filename(file.filename or "foto")
    extension = _validate_extension(original_name, settings)
    if extension not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(
            status_code=STATUS_422,
            detail="Hapus latar hanya didukung untuk gambar JPG, PNG, atau WebP.",
        )

    job_id = new_job_id()
    paths = job_paths(settings_jobs_root(settings), job_id)
    ensure_job_dirs(paths)
    destination = input_path_with_ext(paths, original_name)
    size = await _save_upload(file, destination, settings.max_upload_bytes)
    _verify_upload_magic(destination, extension)

    job = Job(
        id=job_id,
        type="remove_bg",
        status="queued",
        api_key_id=auth.api_key.id if auth.api_key else None,
        client_ip=auth.client_ip,
        input_name=original_name,
        input_size=size,
        input_ext=extension,
        target_format="png",
    )
    return await _accept_job(
        state=state,
        session=session,
        redis=redis,
        auth=auth,
        endpoint="remove_bg",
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
