"""FastAPI application factory for SakuBerkas."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import public_router, router
from app.config import Settings, get_settings
from app.deps import AppState, create_app_state, shutdown_app_state
from app.logging import configure_logging
from app.openapi import API_DESCRIPTION, OPENAPI_TAGS


def create_app(settings: Settings | None = None, state: AppState | None = None) -> FastAPI:
    config = settings or get_settings()
    configure_logging(config.log_level)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app_state = state or create_app_state(config)
        app.state.sakuberkas = app_state
        try:
            yield
        finally:
            if state is None:
                await shutdown_app_state(app_state)

    show_docs = config.docs_enabled
    app = FastAPI(
        title=config.app_name,
        version=config.app_version,
        description=API_DESCRIPTION,
        openapi_tags=OPENAPI_TAGS,
        docs_url="/docs" if show_docs else None,
        redoc_url="/redoc" if (show_docs and config.redoc_enabled) else None,
        openapi_url="/openapi.json" if show_docs else None,
        lifespan=lifespan,
    )

    # CORS is only an additional layer, never the primary protection (PRD API-7).
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["X-API-Key", "X-Job-Token", "X-Turnstile-Token", "Content-Type"],
        expose_headers=["X-RateLimit-Remaining", "Content-Disposition"],
        max_age=600,
    )

    app.include_router(router)
    app.include_router(public_router)

    @app.get("/", include_in_schema=False)
    async def root() -> dict:
        return {
            "name": config.app_name,
            "version": config.app_version,
            "docs": "/docs" if config.docs_enabled else None,
            "redoc": (
                "/redoc" if (config.docs_enabled and config.redoc_enabled) else None
            ),
        }

    return app


app = create_app()
