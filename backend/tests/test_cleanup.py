"""Auto-cleanup tests for /tmp/sakuberkas_jobs/{job_id}/ workspaces."""

from __future__ import annotations

import asyncio
import os
from datetime import timedelta
from time import time

import pytest
from sqlmodel import Session

import app.worker as worker_module
from app.config import Settings
from app.db import Job, make_engine, utcnow
from app.storage import job_paths, settings_jobs_root


def _prepare_job(engine, jobs_root, job_id, status, finished_at=None) -> None:
    from sqlmodel import SQLModel

    SQLModel.metadata.create_all(engine)
    paths = job_paths(jobs_root, job_id)
    (paths.input_dir).mkdir(parents=True, exist_ok=True)
    (paths.output_dir).mkdir(parents=True, exist_ok=True)
    (paths.input_dir / "input.docx").write_bytes(b"x")
    with Session(engine) as session:
        session.add(
            Job(
                id=job_id,
                type="convert",
                status=status,
                input_name="doc.docx",
                input_size=1,
                input_ext=".docx",
                target_format="pdf",
                created_at=utcnow(),
                finished_at=finished_at,
            )
        )
        session.commit()


@pytest.fixture()
def worker_env(tmp_path, monkeypatch):
    cfg = Settings(
        database_url=f"sqlite:///{tmp_path / 'cleanup.db'}",
        redis_url="redis://localhost:6399/15",
        jobs_root=tmp_path / "jobs",
        require_turnstile=False,
        job_ttl_minutes=30,
    )
    worker_module.reset_worker_engine()
    monkeypatch.setattr(worker_module, "get_settings", lambda: cfg)
    engine = make_engine(cfg.database_url)
    from sqlmodel import SQLModel

    SQLModel.metadata.create_all(engine)
    yield cfg, engine
    worker_module.reset_worker_engine()


def test_cleanup_removes_finished_old_jobs(worker_env):
    cfg, engine = worker_env
    root = settings_jobs_root(cfg)
    old_done = "done-old"
    fresh_done = "done-fresh"
    processing = "processing-job"
    failed_old = "failed-old"
    _prepare_job(engine, root, old_done, "done", finished_at=utcnow() - timedelta(minutes=31))
    _prepare_job(engine, root, fresh_done, "done", finished_at=utcnow() - timedelta(minutes=5))
    _prepare_job(engine, root, processing, "processing", finished_at=None)
    _prepare_job(engine, root, failed_old, "failed", finished_at=utcnow() - timedelta(minutes=45))

    removed = asyncio.run(worker_module.cleanup_expired_jobs())
    assert removed == 2
    assert not (root / old_done).exists()
    assert not (root / failed_old).exists()
    assert (root / fresh_done).exists()
    assert (root / processing).exists()


def test_cleanup_removes_orphan_dirs_after_ttl(worker_env):
    cfg, _engine = worker_env
    root = settings_jobs_root(cfg)
    orphan_old = root / "orphan-old"
    orphan_fresh = root / "orphan-fresh"
    orphan_old.mkdir(parents=True)
    orphan_fresh.mkdir(parents=True)
    old_stamp = time() - 3600
    os.utime(orphan_old, (old_stamp, old_stamp))
    asyncio.run(worker_module.cleanup_expired_jobs())
    assert not orphan_old.exists()
    assert orphan_fresh.exists()


def test_cleanup_job_without_finished_at_kept(worker_env):
    cfg, engine = worker_env
    root = settings_jobs_root(cfg)
    job_id = "done-no-finished"
    _prepare_job(engine, root, job_id, "done", finished_at=None)
    asyncio.run(worker_module.cleanup_expired_jobs())
    assert (root / job_id).exists()


def test_worker_settings_concurrency():
    assert worker_module.WorkerSettings.max_jobs == 2
    # Cron runs every 10 minutes.
    crons = worker_module.WorkerSettings.cron_jobs
    assert crons
    assert crons[0].minute == {0, 10, 20, 30, 40, 50}
