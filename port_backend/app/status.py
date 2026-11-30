"""Public status page data: health checks every few minutes, uptime history, Lighthouse.

A background thread runs the checks every CHECK_EVERY seconds and stores each result in
status.db (next to stats.db, so deploys never touch it). /api/status reports the latest
result per check, uptime over 24 h / 7 d / 30 d, a 90-day daily history and the last
Lighthouse scores (lighthouse.json, uploaded by deploy.ps1). Nothing private is exposed:
checks report up/down and timings only, never keys or messages.
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
import urllib.request
from pathlib import Path

from . import coach, garage_store, mailer, telegram_bot

_garage = os.environ.get("GARAGE_FILE")
DATA_DIR = Path(_garage).parent if _garage else Path(__file__).parent
DB_PATH = Path(os.environ.get("STATUS_DB") or DATA_DIR / "status.db")
LIGHTHOUSE = DATA_DIR / "lighthouse.json"
CHECK_EVERY = int(os.environ.get("STATUS_EVERY", "300"))
KEEP_DAYS = 95
SITE_URL = os.environ.get("SITE_URL") or next(
    (o for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.startswith("https://")), "")
STARTED = int(time.time())

# name, label shown on the page, what it means
CHECKS = [
    ("website", "Website", "The site answers over HTTPS"),
    ("api", "API", "The FastAPI backend answers"),
    ("data", "Data store", "Build logs and stats can be read and written"),
    ("email", "Contact email", "The contact form can send mail"),
    ("coach", "Track Day coach", "Telegram bot + Gemini advice"),
]
_lock = threading.Lock()


def _db() -> sqlite3.Connection:
    con = sqlite3.connect(DB_PATH)
    con.execute("CREATE TABLE IF NOT EXISTS checks (ts INTEGER NOT NULL, name TEXT NOT NULL, ok INTEGER NOT NULL, ms INTEGER NOT NULL, note TEXT NOT NULL)")
    con.execute("CREATE INDEX IF NOT EXISTS checks_ts ON checks(ts)")
    return con


def _get(url: str, timeout: float = 10) -> tuple[bool, int]:
    t = time.perf_counter()
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "portfolio-status/1 (python)"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            ok = 200 <= r.status < 400
    except Exception:
        ok = False
    return ok, int((time.perf_counter() - t) * 1000)


def _check(name: str) -> tuple[bool, int, str]:
    """Run one check: (ok, milliseconds, short public note)."""
    t = time.perf_counter()
    ms = lambda: int((time.perf_counter() - t) * 1000)  # noqa: E731
    if name == "website":
        if not SITE_URL:
            return True, 0, "not monitored locally"
        ok, took = _get(SITE_URL.rstrip("/") + "/")
        return ok, took, "" if ok else "no answer"
    if name == "api":
        ok, took = _get("http://127.0.0.1:8001/api/health", 5)
        return ok, took, "" if ok else "no answer"
    if name == "data":
        try:
            garage_store.get()
            with _db() as con:
                con.execute("SELECT 1")
            return True, ms(), ""
        except Exception:
            return False, ms(), "read/write failed"
    if name == "email":
        on = mailer.configured()
        return on, 0, "configured" if on else "not configured"
    if name == "coach":
        if not telegram_bot.configured():
            return False, 0, "bot not configured"
        try:  # ask Telegram whether the webhook is set and delivering
            url = f"https://api.telegram.org/bot{os.environ['TELEGRAM_BOT_TOKEN']}/getWebhookInfo"
            with urllib.request.urlopen(url, timeout=10) as r:
                info = json.load(r).get("result", {})
            ok = bool(info.get("url")) and not info.get("last_error_message")
            note = ("webhook set" if ok else "webhook error") + ("" if coach.configured() else " · no Gemini key")
            return ok, ms(), note
        except Exception:
            return False, ms(), "Telegram unreachable"
    return False, 0, "unknown"


def run_checks() -> None:
    now = int(time.time())
    rows = [(now, name, *(lambda r: (int(r[0]), r[1], r[2]))(_check(name))) for name, _, _ in CHECKS]
    with _lock, _db() as con:
        con.executemany("INSERT INTO checks VALUES (?, ?, ?, ?, ?)", rows)
        con.execute("DELETE FROM checks WHERE ts < ?", (now - KEEP_DAYS * 86400,))


def _loop() -> None:
    while True:
        try:
            run_checks()
        except Exception as e:  # never let the monitor die
            print(f"status: checks failed: {e}")
        time.sleep(CHECK_EVERY)


def start() -> None:
    """Start the background checker (once per process)."""
    if os.environ.get("STATUS_DISABLED"):
        return
    threading.Thread(target=_loop, name="status-checks", daemon=True).start()


def report() -> dict:
    now = int(time.time())
    out = []
    with _lock, _db() as con:
        for name, label, what in CHECKS:
            last = con.execute("SELECT ts, ok, ms, note FROM checks WHERE name=? ORDER BY ts DESC LIMIT 1", (name,)).fetchone()
            up = {}
            for key, secs in (("24h", 86400), ("7d", 7 * 86400), ("30d", 30 * 86400)):
                n, good = con.execute("SELECT COUNT(*), COALESCE(SUM(ok), 0) FROM checks WHERE name=? AND ts>=?", (name, now - secs)).fetchone()
                up[key] = round(100 * good / n, 2) if n else None
            # one cell per day for 90 days: share of good checks (None = no data)
            start = now - 90 * 86400 + 1  # so a check made right now lands in the last cell (89)
            days = dict(con.execute(
                "SELECT (ts - ?) / 86400, 1.0 * SUM(ok) / COUNT(*) FROM checks WHERE name=? AND ts>=? GROUP BY (ts - ?) / 86400",
                (start, name, start, start)).fetchall())
            out.append({
                "name": name, "label": label, "what": what,
                "ok": bool(last[1]) if last else None, "ms": last[2] if last else None,
                "note": last[3] if last else "waiting for the first check", "checked": last[0] if last else None,
                "uptime": up, "days": [None if days.get(i) is None else round(days[i], 3) for i in range(90)],
            })
    lh = None
    if LIGHTHOUSE.exists():
        try:
            lh = json.loads(LIGHTHOUSE.read_text(encoding="utf-8"))
        except ValueError:
            lh = None
    core = [c for c in out if c["name"] in ("website", "api", "data")]
    overall = "down" if any(c["ok"] is False for c in core) else ("degraded" if any(c["ok"] is False for c in out) else "ok")
    return {"overall": overall, "checks": out, "started": STARTED, "now": now, "every": CHECK_EVERY, "lighthouse": lh}
