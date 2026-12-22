"""Database models and engine helpers (SQLite in WAL mode)."""

from __future__ import annotations

from collections.abc import Generator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import event
from sqlalchemy.engine import Engine
from sqlmodel import Field, Session, SQLModel, create_engine


def utcnow() -> datetime:
    """Timezone-aware UTC timestamp, stored as ISO text by SQLAlchemy."""

    return datetime.now(UTC)


class ApiKey(SQLModel, table=True):
    __tablename__ = "api_keys"

    id: int | None = Field(default=None, primary_key=True)
    name: str
    key_prefix: str = Field(index=True)
    key_hash: str = Field(index=True, unique=True)
    rate_limit_per_min: int = 30
    monthly_quota: int = 500
    is_active: bool = True
    created_at: datetime = Field(default_factory=utcnow)
    last_used_at: datetime | None = None


class Job(SQLModel, table=True):
    __tablename__ = "jobs"

    id: str = Field(primary_key=True)
    type: str = Field(index=True)
    status: str = Field(default="queued", index=True)
    api_key_id: int | None = Field(default=None, index=True)
    client_ip: str | None = None
    input_name: str
    input_size: int = 0
    input_ext: str = ""
    target_format: str | None = None
    compression_level: str | None = None
    # `pdf_tool` jobs: target_format holds the operation (protect/unlock/ocr/repair).
    # Passwords are never persisted in the database; they are written to the
    # job workspace as a 0600 file and deleted right after the job runs.
    ocr_language: str | None = None
    output_name: str | None = None
    output_size: int | None = None
    error_message: str | None = None
    # SHA-256 of the per-job access token issued to unauthenticated (public
    # web) clients so they can poll status and download the result.
    public_token_hash: str | None = Field(default=None, index=True)
    created_at: datetime = Field(default_factory=utcnow)
    started_at: datetime | None = None
    finished_at: datetime | None = None
    expires_at: datetime | None = None


class UsageLog(SQLModel, table=True):
    __tablename__ = "usage_logs"

    id: int | None = Field(default=None, primary_key=True)
    api_key_id: int | None = Field(default=None, index=True)
    client_ip: str | None = None
    endpoint: str
    job_id: str | None = None
    success: bool = True
    created_at: datetime = Field(default_factory=utcnow)


def _configure_sqlite(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA busy_timeout=5000")
    cursor.close()


def make_engine(database_url: str) -> Engine:
    if database_url.startswith("sqlite"):
        # Ensure the directory exists for file-based databases.
        raw_path = database_url.split("///")[-1]
        if raw_path and raw_path != ":memory:":
            Path(raw_path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)
    connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
    engine = create_engine(database_url, connect_args=connect_args, echo=False, future=True)
    if database_url.startswith("sqlite"):
        event.listen(engine, "connect", _configure_sqlite)
    return engine


def init_db(engine: Engine) -> None:
    SQLModel.metadata.create_all(engine)


@contextmanager
def session_scope(engine: Engine) -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session


def get_session(engine: Engine):
    def _dependency() -> Generator[Session, None, None]:
        with Session(engine) as session:
            yield session

    return _dependency
