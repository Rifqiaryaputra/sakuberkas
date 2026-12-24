"""Pydantic schemas used by API responses and documentation."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class JobStatusResponse(BaseModel):
    id: str
    type: str
    status: Literal["queued", "processing", "done", "failed"]
    input_name: str
    input_size: int
    # For `convert`: target extension; for `pdf_tool`: operation name.
    target_format: str | None = None
    compression_level: str | None = None
    ocr_language: str | None = None
    output_name: str | None = None
    output_size: int | None = None
    error: str | None = None
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    expires_at: datetime | None = None
    download_url: str | None = None


class QueueInfo(BaseModel):
    position: int | None = None
    active_jobs: int = 0
    max_jobs: int = 2
    waiting: int = 0


class JobAcceptedResponse(BaseModel):
    job_id: str = Field(alias="jobId")
    status: Literal["queued"] = "queued"
    queue: QueueInfo
    message: str = "Job masuk antrean. Pantau status lewat GET /api/v1/jobs/{id}."
    # Returned only for public (no API key) jobs; send as `X-Job-Token` when
    # polling/downloading. API-key jobs are accessed with the same X-API-Key.
    job_token: str | None = Field(default=None, alias="jobToken")

    model_config = {"populate_by_name": True}


class ErrorResponse(BaseModel):
    detail: str


class AiSummarizeRequest(BaseModel):
    text: str
    language: str = "Bahasa Indonesia"


class AiTranslateRequest(BaseModel):
    text: str
    target_lang: str = "English"


class PdfAiRequest(BaseModel):
    action: Literal["summarize", "translate"]
    text: str
    target_lang: str = "English"


class AiResponse(BaseModel):
    result: str
    model: str


class HealthResponse(BaseModel):
    status: str
    version: str
    queue: QueueInfo
