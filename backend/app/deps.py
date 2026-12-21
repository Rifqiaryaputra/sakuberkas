"""Application state and request dependencies."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass
from typing import Annotated

import redis.asyncio as redis
from fastapi import Depends, Request
from sqlmodel import Session, SQLModel

import app.queue as queue_module
import app.redis_client as redis_module
from app.config import Settings
from app.db import make_engine
from app.security import KeyRecord


@dataclass
class AppState:
    settings: Settings
    engine: object
    redis: redis.Redis

    @property
    def jobs_root(self):
        return self.settings.jobs_root.expanduser().resolve()


@dataclass(slots=True)
class AuthContext:
    api_key: KeyRecord | None
    client_ip: str
    via_api_key: bool


def get_app_state(request: Request) -> AppState:
    return request.app.state.sakuberkas


def get_redis_dep(request: Request) -> redis.Redis:
    return request.app.state.sakuberkas.redis


def session_dependency(request: Request) -> Iterator[Session]:
    state: AppState = request.app.state.sakuberkas
    with Session(state.engine) as session:  # type: ignore[arg-type]
        yield session


StateDep = Annotated[AppState, Depends(get_app_state)]
RedisDep = Annotated[redis.Redis, Depends(get_redis_dep)]
SessionDep = Annotated[Session, Depends(session_dependency)]


def create_app_state(settings: Settings, redis_client: redis.Redis | None = None) -> AppState:
    engine = make_engine(settings.database_url)
    SQLModel.metadata.create_all(engine)
    client = redis_client or redis_module.get_redis(settings.redis_url)
    return AppState(settings=settings, engine=engine, redis=client)


async def shutdown_app_state(state: AppState) -> None:
    await queue_module.close_arq_pool()
    try:
        await state.redis.aclose()
    except Exception:  # pragma: no cover
        pass
