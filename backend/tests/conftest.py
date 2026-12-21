"""Shared pytest fixtures. All tests use fakeredis and a temp SQLite DB."""

from __future__ import annotations

import io
import os
import sys
import zipfile
from pathlib import Path

import fakeredis
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session

# Ensure the project root is importable when pytest runs from backend/.
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import app.worker as worker_module  # noqa: E402
from app.config import Settings, reset_settings_cache  # noqa: E402
from app.db import ApiKey, make_engine  # noqa: E402
from app.deps import create_app_state  # noqa: E402
from app.main import create_app  # noqa: E402
from app.queue import set_arq_pool  # noqa: E402
from app.security import generate_api_key  # noqa: E402


@pytest.fixture()
def settings(tmp_path) -> Settings:
    os.environ["SAKUBERKAS_REQUIRE_TURNSTILE"] = "false"
    reset_settings_cache()
    cfg = Settings(
        database_url=f"sqlite:///{tmp_path / 'test.db'}",
        redis_url="redis://localhost:6399/15",
        jobs_root=tmp_path / "jobs",
        require_turnstile=False,
        turnstile_secret=None,
        max_upload_bytes=50 * 1024 * 1024,
    )
    yield cfg
    reset_settings_cache()


@pytest.fixture()
def redis_client():
    """Sync fake client wrapped in an async adapter safe across event loops.

    The stock fakeredis async connection binds to the first event loop;
    TestClient spins up a new loop per context, so we run the sync fakeredis
    client and adapt its API instead.
    """

    sync_client = fakeredis.FakeRedis(decode_responses=True)

    class _SyncAdapter:
        def __init__(self, inner):
            self._inner = inner

        def __getattr__(self, name):
            attr = getattr(self._inner, name)
            if callable(attr):

                def wrapper(*args, **kwargs):
                    result = attr(*args, **kwargs)
                    if hasattr(result, "__iter__") and not isinstance(result, (str, bytes, dict)):
                        result = list(result)
                    return _CoroResult(result)

                return wrapper
            return attr

        def pipeline(self, *args, **kwargs):
            return _PipelineAdapter(self._inner.pipeline(*args, **kwargs))

        async def aclose(self):
            self._inner.close()

    class _CoroResult:
        def __init__(self, value):
            self._value = value

        async def _coro(self):
            return self._value

        def __await__(self):
            return self._coro().__await__()

        def __call__(self):
            # Calling lets tests do ``asyncio.run(redis.flushdb())``.
            return self._coro()

    class _PipelineAdapter:
        def __init__(self, pipe):
            self._pipe = pipe

        def __getattr__(self, name):
            attr = getattr(self._pipe, name)

            def wrapper(*args, **kwargs):
                result = attr(*args, **kwargs)
                if result is self._pipe:
                    return self
                return result

            return wrapper

        def execute(self):
            return _CoroResult(self._pipe.execute())

    yield _SyncAdapter(sync_client)


@pytest.fixture()
def state(settings, redis_client, monkeypatch):
    app_state = create_app_state(settings, redis_client=redis_client)
    # Worker uses a module-level engine keyed by database_url; point it to test db.
    worker_module.reset_worker_engine()
    monkeypatch.setattr(worker_module, "get_settings", lambda: settings)
    yield app_state
    worker_module.reset_worker_engine()


class FakeArqPool:
    """Minimal ARQ pool replacement that records enqueued jobs."""

    def __init__(self):
        self.jobs: list[tuple[str, tuple]] = []

    async def enqueue_job(self, function_name: str, *args, _job_id=None):
        self.jobs.append((function_name, args))
        return type("FakeJob", (), {"job_id": _job_id or args[0]})()

    async def aclose(self):
        return None


@pytest.fixture()
def arq_pool():
    pool = FakeArqPool()
    set_arq_pool(pool)
    yield pool
    set_arq_pool(None)


@pytest.fixture()
def app(settings, redis_client, monkeypatch, arq_pool):
    app_state = create_app_state(settings, redis_client=redis_client)
    worker_module.reset_worker_engine()
    monkeypatch.setattr(worker_module, "get_settings", lambda: settings)
    application = create_app(settings, state=app_state)
    yield application
    worker_module.reset_worker_engine()


@pytest.fixture()
def client(app):
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def api_key(settings, redis_client):
    engine = make_engine(settings.database_url)
    full, prefix, key_hash = generate_api_key()
    with Session(engine) as session:
        record = ApiKey(
            name="test",
            key_prefix=prefix,
            key_hash=key_hash,
            rate_limit_per_min=settings.api_rate_limit_per_min,
            monthly_quota=settings.api_monthly_quota,
            is_active=True,
        )
        session.add(record)
        session.commit()
        session.refresh(record)
        return {"id": record.id, "key": full, "prefix": prefix, "hash": key_hash}


def make_docx_bytes(text: str = "Halo SakuBerkas") -> bytes:
    """Create a minimal valid DOCX using python-docx."""

    from docx import Document

    doc = Document()
    doc.add_heading("SakuBerkas Test", level=1)
    doc.add_paragraph(text)
    buffer = io.BytesIO()
    doc.save(buffer)
    return buffer.getvalue()


def make_png_bytes(size=(64, 64), color=(91, 107, 240)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


def make_docx_with_media(image_bytes: bytes | None = None) -> bytes:
    """Build a minimal DOCX zip that includes an oversized media image."""

    image_bytes = image_bytes or _large_png_bytes()
    docx_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body><w:p><w:r><w:t>Text stays intact</w:t></w:r></w:p></w:body></w:document>"
    )
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("word/document.xml", docx_xml)
        archive.writestr("word/media/image1.jpg", image_bytes)
    return buffer.getvalue()


def _large_png_bytes() -> bytes:
    # Photo-like image with smooth gradients so recompression at lower quality
    # has a measurable effect (random noise is incompressible).
    image = Image.new("RGB", (1200, 1200))
    pixels = image.load()
    for x in range(1200):
        for y in range(1200):
            pixels[x, y] = (
                (x * 255) // 1200,
                (y * 255) // 1200,
                ((x + y) * 255) // 2400,
            )
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=98, subsampling=0)
    return buffer.getvalue()


@pytest.fixture()
def docx_bytes() -> bytes:
    return make_docx_bytes()


@pytest.fixture()
def png_bytes() -> bytes:
    return make_png_bytes()


@pytest.fixture()
def anyio_backend():
    return "asyncio"


# Prevent pytest-asyncio from complaining when running sync tests only.
@pytest.fixture(autouse=True)
def _patch_event_loop():
    yield
