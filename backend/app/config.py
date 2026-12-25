"""Application settings loaded from environment variables (prefix ``SAKUBERKAS_``)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration.

    Every value can be overridden with an environment variable such as
    ``SAKUBERKAS_REDIS_URL``. Defaults are safe for local development and for
    tests (no external network calls, no secret values).
    """

    model_config = SettingsConfigDict(
        env_prefix="SAKUBERKAS_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "SakuBerkas API"
    app_version: str = "0.1.0"
    environment: str = "development"

    # Storage / queue
    database_url: str = "sqlite:///./data/sakuberkas.db"
    redis_url: str = "redis://localhost:6379/0"
    jobs_root: Path = Path("/tmp/sakuberkas_jobs")
    arq_queue_name: str = "sakuberkas:jobs"
    arq_max_jobs: int = 2
    # ARQ results expire after 1 day; job metadata lives in SQLite anyway.
    arq_job_timeout: int = 300
    arq_keep_result: int = 86_400

    # Uploads
    max_upload_bytes: int = 50 * 1024 * 1024
    allowed_extensions: tuple[str, ...] = (
        ".docx",
        ".xlsx",
        ".pptx",
        ".doc",
        ".xls",
        ".ppt",
        ".pdf",
        ".jpg",
        ".jpeg",
        ".png",
        ".webp",
    )

    # Authentication / limits
    api_key_cache_ttl_seconds: int = 300
    api_rate_limit_per_min: int = 30
    api_monthly_quota: int = 500
    public_rate_limit_per_hour: int = 15
    upload_rate_limit_per_min: int = 10
    rembg_rate_limit_per_hour: int = 10

    # Public web protection
    turnstile_secret: str | None = None
    turnstile_verify_url: str = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
    turnstile_timeout_seconds: float = 5.0
    # When true, requests without an API key must present a Turnstile token.
    # Kept configurable so local development and tests can disable it.
    require_turnstile: bool = True
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )

    # Cleanup
    job_ttl_minutes: int = 30
    cleanup_interval_minutes: int = 10

    # External binaries (paths can be overridden in Docker images)
    libreoffice_bin: str = "soffice"
    ghostscript_bin: str = "gs"
    subprocess_timeout_seconds: int = 180

    # PDF Intelligence (Gemini AI). Keys use their plain names so they can be
    # shared with the standard `.env` convention; never expose them to frontend.
    gemini_api_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("GEMINI_API_KEY", "SAKUBERKAS_GEMINI_API_KEY"),
    )
    gemini_model: str = Field(
        default="gemini-3-flash-preview",
        validation_alias=AliasChoices("GEMINI_MODEL", "SAKUBERKAS_GEMINI_MODEL"),
    )
    ai_max_input_chars: int = 18_000
    ai_timeout_seconds: float = 60.0
    ai_rate_limit_per_min: int = 5
    ai_rate_limit_per_hour: int = 10

    # Background removal (rembg/onnxruntime, runs in ARQ worker)
    rembg_model: str = Field(
        default="isnet-general-use",
        validation_alias=AliasChoices("REMBG_MODEL", "SAKUBERKAS_REMBG_MODEL"),
    )
    rembg_max_pixels: int = 4_000_000

    # Interactive API docs. SAKUBERKAS_DOCS_ENABLED=false is the master switch
    # (disables /docs, /redoc and /openapi.json); SAKUBERKAS_REDOC_ENABLED=false
    # hides /redoc alone while /docs stays available.
    docs_enabled: bool = True
    redoc_enabled: bool = True

    # Logging
    log_level: str = "INFO"

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() in {"production", "prod"}

    @model_validator(mode="after")
    def _reject_wildcard_cors_in_production(self) -> Settings:
        if self.is_production and any(origin.strip() == "*" for origin in self.cors_origins):
            raise ValueError(
                "Wildcard CORS origin '*' tidak boleh dipakai saat environment production. "
                "Isi SAKUBERKAS_CORS_ORIGINS dengan origin frontend yang eksplisit."
            )
        return self

    @property
    def max_upload_mb(self) -> int:
        return self.max_upload_bytes // (1024 * 1024)


@lru_cache
def get_settings() -> Settings:
    return Settings()


def reset_settings_cache() -> None:
    """Used by tests after overriding environment variables."""

    get_settings.cache_clear()
