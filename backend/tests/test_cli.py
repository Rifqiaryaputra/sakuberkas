"""CLI create-key / deactivate-key tests."""

from __future__ import annotations

import json

from sqlmodel import Session, select

from app import cli
from app.db import ApiKey, make_engine


def _run_cli(settings, monkeypatch, capsys, *args):
    monkeypatch.setattr(cli, "get_settings", lambda: settings)
    code = cli.main(list(args))
    captured = capsys.readouterr()
    return code, captured.out


def test_create_key_prints_full_key_once(settings, monkeypatch, capsys):
    code, out = _run_cli(settings, monkeypatch, capsys, "create-key", "--name", "pribadi", "--json")
    assert code == 0
    payload = json.loads(out)
    assert payload["api_key"].startswith("sb_live_")
    assert len(payload["api_key"]) > 20
    assert payload["key_prefix"] == payload["api_key"][:12]
    assert payload["name"] == "pribadi"

    engine = make_engine(settings.database_url)
    with Session(engine) as session:
        record = session.exec(select(ApiKey)).first()
        assert record is not None
        assert record.key_hash != payload["api_key"]
        assert len(record.key_hash) == 64
        assert record.is_active is True


def test_deactivate_key_by_prefix(settings, monkeypatch, capsys):
    _code, out = _run_cli(settings, monkeypatch, capsys, "create-key", "--name", "x", "--json")
    payload = json.loads(out)
    code, out = _run_cli(
        settings, monkeypatch, capsys, "deactivate-key", "--prefix", payload["key_prefix"]
    )
    assert code == 0
    assert "dinonaktifkan" in out
    engine = make_engine(settings.database_url)
    with Session(engine) as session:
        record = session.get(ApiKey, payload["id"])
        assert record.is_active is False


def test_deactivate_key_by_id(settings, monkeypatch, capsys):
    _code, out = _run_cli(settings, monkeypatch, capsys, "create-key", "--json")
    payload = json.loads(out)
    code, _out = _run_cli(
        settings, monkeypatch, capsys, "deactivate-key", "--id", str(payload["id"])
    )
    assert code == 0


def test_deactivate_unknown_key(settings, monkeypatch, capsys):
    code, _out = _run_cli(settings, monkeypatch, capsys, "deactivate-key", "--id", "999")
    assert code == 1


def test_list_keys_never_prints_full_key(settings, monkeypatch, capsys):
    _code, out = _run_cli(settings, monkeypatch, capsys, "create-key", "--json")
    payload = json.loads(out)
    code, listing = _run_cli(settings, monkeypatch, capsys, "list-keys")
    assert code == 0
    assert payload["api_key"] not in listing
    assert payload["key_prefix"] in listing
