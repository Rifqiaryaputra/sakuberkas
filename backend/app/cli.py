"""Management CLI: ``python -m app.cli create-key`` / ``deactivate-key``."""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import asdict

from sqlmodel import Session, select

from app.config import get_settings
from app.db import ApiKey, make_engine
from app.security import generate_api_key, hash_api_key


def _ensure_db(engine):
    from sqlmodel import SQLModel

    SQLModel.metadata.create_all(engine)


def create_key(args: argparse.Namespace) -> int:
    settings = get_settings()
    engine = make_engine(settings.database_url)
    _ensure_db(engine)
    full_key, prefix, key_hash = generate_api_key()
    with Session(engine) as session:
        record = ApiKey(
            name=args.name,
            key_prefix=prefix,
            key_hash=key_hash,
            rate_limit_per_min=args.rate_limit_per_min,
            monthly_quota=args.monthly_quota,
            is_active=True,
        )
        session.add(record)
        session.commit()
        session.refresh(record)
        payload = {
            "id": record.id,
            "name": record.name,
            "key_prefix": record.key_prefix,
            "rate_limit_per_min": record.rate_limit_per_min,
            "monthly_quota": record.monthly_quota,
            "is_active": record.is_active,
            "created_at": record.created_at.isoformat() if record.created_at else None,
            "api_key": full_key,
        }
    if args.json:
        print(json.dumps(payload, indent=2))
    else:
        print("API Key dibuat. Simpan sekarang: nilai penuh hanya ditampilkan sekali.")
        print(f"  id           : {payload['id']}")
        print(f"  name         : {payload['name']}")
        print(f"  key_prefix   : {payload['key_prefix']}")
        print(f"  rate_limit   : {payload['rate_limit_per_min']}/menit")
        print(f"  monthly_quota: {payload['monthly_quota']}/bulan")
        print(f"  api_key      : {payload['api_key']}")
    return 0


def deactivate_key(args: argparse.Namespace) -> int:
    settings = get_settings()
    engine = make_engine(settings.database_url)
    _ensure_db(engine)
    with Session(engine) as session:
        record: ApiKey | None = None
        if args.id is not None:
            record = session.get(ApiKey, args.id)
        elif args.key:
            record = session.exec(
                select(ApiKey).where(ApiKey.key_hash == hash_api_key(args.key))
            ).first()
        elif args.prefix:
            matches = session.exec(select(ApiKey).where(ApiKey.key_prefix == args.prefix)).all()
            if len(matches) > 1:
                print(
                    "Lebih dari satu API Key cocok dengan prefix; gunakan --id.",
                    file=sys.stderr,
                )
                return 2
            record = matches[0] if matches else None
        else:
            print("Sertakan --id, --prefix, atau --key.", file=sys.stderr)
            return 2
        if record is None:
            print("API Key tidak ditemukan.", file=sys.stderr)
            return 1
        record.is_active = False
        session.add(record)
        session.commit()
        if args.json:
            print(json.dumps(asdict(record), default=str, indent=2))
        else:
            print(f"API Key id={record.id} ({record.key_prefix}...) dinonaktifkan.")
    # Cache entries expire naturally within 5 minutes; invalidate if Redis reachable.
    try:
        import redis

        client = redis.from_url(settings.redis_url)
        client.delete(f"sakuberkas:api-key:{record.key_hash}")
    except Exception:  # pragma: no cover - Redis optional for CLI
        pass
    return 0


def list_keys(args: argparse.Namespace) -> int:
    settings = get_settings()
    engine = make_engine(settings.database_url)
    _ensure_db(engine)
    with Session(engine) as session:
        records = session.exec(select(ApiKey).order_by(ApiKey.id)).all()
    for record in records:
        print(
            f"{record.id}\t{record.name}\t{record.key_prefix}\tactive={record.is_active}"
            f"\trate={record.rate_limit_per_min}/m\tquota={record.monthly_quota}/mo"
        )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="SakuBerkas API Key CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    create = sub.add_parser("create-key", help="Buat API Key baru (ditampilkan sekali)")
    create.add_argument("--name", default="personal", help="Label kunci")
    create.add_argument(
        "--rate-limit-per-min", type=int, default=get_settings().api_rate_limit_per_min
    )
    create.add_argument("--monthly-quota", type=int, default=get_settings().api_monthly_quota)
    create.add_argument("--json", action="store_true", help="Keluaran JSON")
    create.set_defaults(func=create_key)

    deactivate = sub.add_parser("deactivate-key", help="Nonaktifkan API Key")
    deactivate.add_argument("--id", type=int)
    deactivate.add_argument("--prefix")
    deactivate.add_argument("--key", help="Nilai penuh API Key (opsional)")
    deactivate.add_argument("--json", action="store_true")
    deactivate.set_defaults(func=deactivate_key)

    list_parser = sub.add_parser("list-keys", help="Tampilkan daftar API Key (tanpa nilai penuh)")
    list_parser.set_defaults(func=list_keys)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
