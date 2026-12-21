"""One-shot cleanup entry point for external cron (alternative to ARQ cron)."""

from __future__ import annotations

import asyncio

from app.worker import cleanup_expired_jobs


def main() -> None:
    removed = asyncio.run(cleanup_expired_jobs())
    print(f"cleanup removed {removed} workspace(s)")


if __name__ == "__main__":
    main()
