"""ARQ worker: executes queued conversion/compression jobs and runs cleanup cron."""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

from arq import cron
from arq.connections import RedisSettings
from sqlmodel import Session

from app.config import Settings, get_settings
from app.db import Job, make_engine, utcnow
from app.logging import configure_logging
from app.processing import (
    ProcessingError,
    process_compress,
    process_convert,
    process_remove_bg,
)
from app.storage import (
    consume_job_password,
    input_path_with_ext,
    job_paths,
    remove_job_dir,
    settings_jobs_root,
)

logger = logging.getLogger("sakuberkas.worker")

_engine = None
_engine_url: str | None = None


def _engine_for(settings: Settings):
    global _engine, _engine_url
    if _engine is None or _engine_url != settings.database_url:
        _engine = make_engine(settings.database_url)
        _engine_url = settings.database_url
    return _engine


def reset_worker_engine() -> None:
    """Test helper to drop the cached engine after changing settings."""

    global _engine, _engine_url
    _engine = None
    _engine_url = None


def _paths_for(settings: Settings, job_id: str):
    return job_paths(settings_jobs_root(settings), job_id)


def _load_job(job_id: str, settings: Settings) -> Job | None:
    with Session(_engine_for(settings)) as session:
        return session.get(Job, job_id)


def _set_status(
    job_id: str,
    settings: Settings,
    *,
    status: str,
    output_name: str | None = None,
    output_size: int | None = None,
    error_message: str | None = None,
) -> None:
    now = utcnow()
    expires = now + timedelta(minutes=settings.job_ttl_minutes)
    with Session(_engine_for(settings)) as session:
        record = session.get(Job, job_id)
        if record is None:
            return
        record.status = status
        if status == "processing":
            record.started_at = now
        else:
            record.finished_at = now
            record.expires_at = expires
        if output_name is not None:
            record.output_name = output_name
        if output_size is not None:
            record.output_size = output_size
        if error_message is not None:
            record.error_message = error_message[:500]
        session.add(record)
        session.commit()


async def run_job(_ctx, job_id: str) -> dict:
    """ARQ task entrypoint. Keeps logs to technical metadata only."""

    settings = get_settings()
    job = _load_job(job_id, settings)
    if job is None:
        logger.warning("job %s not found in database", job_id)
        return {"job_id": job_id, "status": "missing"}

    paths = _paths_for(settings, job_id)
    if not paths.root.exists():
        logger.warning("job %s workspace missing; marking failed", job_id)
        _set_status(job_id, settings, status="failed", error_message="Job workspace is missing")
        return {"job_id": job_id, "status": "failed"}

    _set_status(job_id, settings, status="processing")
    logger.info("job %s started type=%s", job_id, job.type)

    source = input_path_with_ext(paths, job.input_name)
    if not source.exists():
        _set_status(job_id, settings, status="failed", error_message="Uploaded file is missing")
        return {"job_id": job_id, "status": "failed"}

    try:
        if job.type == "convert":
            if not job.target_format:
                raise ProcessingError("Missing target format")
            result = process_convert(
                source, paths.root, job.input_name, job.target_format, settings
            )
        elif job.type == "compress":
            result = process_compress(
                source, paths.root, job.input_name, job.compression_level, settings
            )
        elif job.type == "remove_bg":
            result = process_remove_bg(source, paths.root, job.input_name, settings)
        elif job.type == "pdf_tool":
            from app.processing import process_pdf_tool

            password = consume_job_password(paths)
            result = process_pdf_tool(
                source,
                paths.root,
                job.input_name,
                job.target_format or "",
                settings,
                password=password,
                language=job.ocr_language,
            )
        else:
            raise ProcessingError(f"Unknown job type: {job.type}")
    except ProcessingError as exc:
        logger.warning("job %s failed: %s", job_id, exc)
        _set_status(job_id, settings, status="failed", error_message=str(exc))
        return {"job_id": job_id, "status": "failed"}
    except Exception as exc:  # pragma: no cover - defensive catch
        logger.exception("job %s crashed", job_id)
        _set_status(
            job_id,
            settings,
            status="failed",
            error_message=f"Unexpected error: {type(exc).__name__}",
        )
        return {"job_id": job_id, "status": "failed"}

    size = result.output_path.stat().st_size if result.output_path.exists() else 0
    _set_status(job_id, settings, status="done", output_name=result.output_name, output_size=size)
    logger.info("job %s done output_bytes=%s", job_id, size)
    return {"job_id": job_id, "status": "done", "output_name": result.output_name}


def _mtime(directory) -> datetime | None:
    try:
        return datetime.fromtimestamp(directory.stat().st_mtime, tz=UTC)
    except OSError:
        return None


async def cleanup_expired_jobs(_ctx=None) -> int:
    """Cron task (every 10 minutes): delete finished workspaces older than TTL.

    Rules (also documented in ``docs/DECISIONS.md``):
    - jobs with status ``queued``/``processing`` are never deleted;
    - jobs with status ``done``/``failed`` are deleted once ``finished_at`` is
      older than ``job_ttl_minutes`` (default 30 minutes);
    - orphan directories with no database row are deleted once their mtime is
      older than the TTL.
    """

    settings = get_settings()
    root = settings_jobs_root(settings)
    if not root.exists():
        return 0
    now = utcnow()
    ttl = timedelta(minutes=settings.job_ttl_minutes)
    removed = 0
    with Session(_engine_for(settings)) as session:
        for directory in root.iterdir():
            if not directory.is_dir():
                continue
            job_id = directory.name
            record = session.get(Job, job_id)
            should_remove = False
            if record is None:
                stamp = _mtime(directory)
                should_remove = stamp is not None and stamp + ttl < now
            elif record.status in {"queued", "processing"}:
                should_remove = False
            elif record.finished_at is not None:
                should_remove = record.finished_at + ttl < now
            if should_remove and remove_job_dir(job_paths(root, job_id)):
                removed += 1
                logger.info("cleanup removed workspace job_id=%s", job_id)
    return removed


async def _startup(ctx) -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    ctx["settings"] = settings


async def _shutdown(ctx) -> None:
    return None


class WorkerSettings:
    """Default ARQ worker settings (``arq app.worker.WorkerSettings``)."""

    functions = [run_job]
    cron_jobs = [
        cron(cleanup_expired_jobs, minute={0, 10, 20, 30, 40, 50}, run_at_startup=True),
    ]
    max_jobs = get_settings().arq_max_jobs
    job_timeout = get_settings().arq_job_timeout
    keep_result = get_settings().arq_keep_result
    queue_name = get_settings().arq_queue_name
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    on_startup = _startup
    on_shutdown = _shutdown


def build_worker_settings(settings: Settings | None = None) -> type:
    """Return an ARQ ``WorkerSettings`` class bound to ``settings`` (tests use it)."""

    config = settings or get_settings()

    class BoundWorkerSettings(WorkerSettings):
        max_jobs = config.arq_max_jobs
        job_timeout = config.arq_job_timeout
        keep_result = config.arq_keep_result
        queue_name = config.arq_queue_name
        redis_settings = RedisSettings.from_dsn(config.redis_url)

    return BoundWorkerSettings


__all__ = [
    "WorkerSettings",
    "build_worker_settings",
    "cleanup_expired_jobs",
    "reset_worker_engine",
    "run_job",
]
