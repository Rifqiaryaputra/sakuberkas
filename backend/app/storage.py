"""Job workspace storage under ``/tmp/sakuberkas_jobs/{job_id}/``."""

from __future__ import annotations

import shutil
import uuid
from dataclasses import dataclass
from pathlib import Path

from app.config import Settings

INPUT_FILENAME = "input"
OUTPUT_DIRNAME = "output"


@dataclass(slots=True)
class JobPaths:
    root: Path
    input_dir: Path
    output_dir: Path

    @property
    def input_base(self) -> Path:
        return self.input_dir / INPUT_FILENAME

    def find_output(self) -> Path | None:
        if not self.output_dir.exists():
            return None
        files = [p for p in self.output_dir.iterdir() if p.is_file()]
        if not files:
            return None
        # Prefer the largest file if multiple artifacts exist.
        return max(files, key=lambda p: p.stat().st_size)


def new_job_id() -> str:
    return str(uuid.uuid4())


def job_paths(jobs_root: Path, job_id: str) -> JobPaths:
    root = jobs_root / job_id
    return JobPaths(root=root, input_dir=root / "input", output_dir=root / OUTPUT_DIRNAME)


def ensure_job_dirs(paths: JobPaths) -> None:
    paths.input_dir.mkdir(parents=True, exist_ok=True)
    paths.output_dir.mkdir(parents=True, exist_ok=True)


def input_path_with_ext(paths: JobPaths, original_name: str) -> Path:
    suffix = Path(original_name).suffix.lower()
    return paths.input_dir / f"{INPUT_FILENAME}{suffix}"


def output_path(paths: JobPaths, original_name: str, new_suffix: str) -> Path:
    stem = Path(original_name).stem or "sakuberkas"
    suffix = new_suffix if new_suffix.startswith(".") else f".{new_suffix}"
    return paths.output_dir / f"{stem}{suffix}"


SECRET_FILENAME = ".secret"


def write_job_password(paths: JobPaths, password: str) -> Path:
    """Persist a transient password for a ``pdf_tool`` job inside its workspace.

    Passwords are never stored in SQLite or Redis. The file lives only inside
    ``{jobs_root}/{job_id}/`` (which is auto-cleaned after 30 minutes) and is
    removed by the worker as soon as the job has read it.
    """

    destination = paths.input_dir / SECRET_FILENAME
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(password, encoding="utf-8")
    try:
        destination.chmod(0o600)
    except OSError:  # pragma: no cover - Windows may ignore chmod
        pass
    return destination


def consume_job_password(paths: JobPaths) -> str | None:
    """Read and delete the transient password file (returns None when absent)."""

    secret = paths.input_dir / SECRET_FILENAME
    if not secret.exists():
        return None
    try:
        value = secret.read_text(encoding="utf-8")
    finally:
        secret.unlink(missing_ok=True)
    return value


def safe_filename(name: str, fallback: str = "file") -> str:
    """Strip path separators and control characters from a client filename."""

    cleaned = Path(name).name
    cleaned = "".join(ch for ch in cleaned if ch.isprintable() and ch not in '<>:"|?*\\/')
    cleaned = cleaned.strip().strip(".")
    return cleaned or fallback


def is_within_root(paths: JobPaths, candidate: Path) -> bool:
    try:
        candidate.resolve().relative_to(paths.root.resolve())
        return True
    except ValueError:
        return False


def remove_job_dir(paths: JobPaths) -> bool:
    if paths.root.exists():
        shutil.rmtree(paths.root, ignore_errors=True)
        return True
    return False


def settings_jobs_root(settings: Settings) -> Path:
    return settings.jobs_root.expanduser().resolve()
