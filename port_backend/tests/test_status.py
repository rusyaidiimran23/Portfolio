"""Status page: checks are stored and reported; nothing secret leaks."""
import json

import pytest
from fastapi.testclient import TestClient

from app import garage_store, main, status


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(garage_store, "PATH", tmp_path / "garage.json")
    monkeypatch.setattr(status, "DB_PATH", tmp_path / "status.db")
    monkeypatch.setattr(status, "LIGHTHOUSE", tmp_path / "lighthouse.json")
    monkeypatch.setattr(status, "SITE_URL", "")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "123:secret-token")
    monkeypatch.delenv("TELEGRAM_WEBHOOK_SECRET", raising=False)
    return TestClient(main.app)


def test_report_before_any_check(client):
    r = client.get("/api/status").json()
    assert [c["name"] for c in r["checks"]] == ["website", "api", "data", "email", "coach"]
    assert all(c["ok"] is None for c in r["checks"])


def test_checks_recorded_with_uptime_and_history(client, monkeypatch):
    monkeypatch.setattr(status, "_get", lambda url, timeout=10: (True, 12))
    status.run_checks()
    r = client.get("/api/status").json()
    by = {c["name"]: c for c in r["checks"]}
    assert by["api"]["ok"] is True and by["api"]["uptime"]["24h"] == 100.0
    assert by["data"]["ok"] is True
    assert len(by["api"]["days"]) == 90 and by["api"]["days"][-1] == 1.0
    assert r["overall"] in ("ok", "degraded")       # email/coach aren't set up in tests
    assert "secret-token" not in json.dumps(r)       # keys never leave the server


def test_core_failure_is_down(client, monkeypatch):
    monkeypatch.setattr(status, "_get", lambda url, timeout=10: (False, 5000))
    status.run_checks()
    assert client.get("/api/status").json()["overall"] == "down"


def test_lighthouse_scores_passed_through(client):
    status.LIGHTHOUSE.write_text(json.dumps({"mobile": {"performance": 91}}), encoding="utf-8")
    assert client.get("/api/status").json()["lighthouse"]["mobile"]["performance"] == 91
