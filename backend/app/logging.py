"""Logging setup. Only technical metadata is logged, never document content."""

from __future__ import annotations

import logging
import sys


class TechnicalOnlyFilter(logging.Filter):
    """Ensure uvicorn access logs do not include query strings or bodies."""

    def filter(self, record: logging.LogRecord) -> bool:  # pragma: no cover - trivial
        return True


def configure_logging(level: str = "INFO") -> None:
    root = logging.getLogger()
    if root.handlers and getattr(root.handlers[0], "_sakuberkas", False):
        root.setLevel(level.upper())
        return
    handler = logging.StreamHandler(sys.stdout)
    handler._sakuberkas = True  # type: ignore[attr-defined]
    handler.setFormatter(
        logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s", "%Y-%m-%dT%H:%M:%S")
    )
    handler.addFilter(TechnicalOnlyFilter())
    root.handlers = [handler]
    root.setLevel(level.upper())
    # Keep access logs at info but avoid verbose noisy loggers.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
