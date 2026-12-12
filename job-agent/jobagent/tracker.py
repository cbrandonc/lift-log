"""SQLite log of every job seen, scored, applied to and followed up on."""
from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

DB = Path(__file__).resolve().parent.parent / "data" / "jobs.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  source TEXT, title TEXT, company TEXT, location TEXT, url TEXT,
  posted TEXT, first_seen TEXT,
  score INTEGER, fit_json TEXT,
  status TEXT,            -- seen | skipped | queued_manual | applied | error
  apply_method TEXT,      -- email | manual
  contact_name TEXT, contact_email TEXT,
  cover_letter TEXT, follow_up_subject TEXT, follow_up_body TEXT,
  applied_at TEXT, followed_up_at TEXT, note TEXT
);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Tracker:
    def __init__(self, path: Path = DB):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)

    def known(self, job_id: str) -> bool:
        return self.db.execute("SELECT 1 FROM jobs WHERE id=?", (job_id,)).fetchone() is not None

    def add(self, job) -> None:
        self.db.execute(
            "INSERT OR IGNORE INTO jobs (id, source, title, company, location, url, posted, first_seen, status)"
            " VALUES (?,?,?,?,?,?,?,?, 'seen')",
            (job.id, job.source, job.title, job.company, job.location, job.url, job.posted, now()))
        self.db.commit()

    def update(self, job_id: str, **fields) -> None:
        if "fit_json" in fields and not isinstance(fields["fit_json"], str):
            fields["fit_json"] = json.dumps(fields["fit_json"])
        cols = ", ".join(f"{k}=?" for k in fields)
        self.db.execute(f"UPDATE jobs SET {cols} WHERE id=?", (*fields.values(), job_id))
        self.db.commit()

    def applied_today(self) -> int:
        today = datetime.now(timezone.utc).date().isoformat()
        return self.db.execute("SELECT COUNT(*) FROM jobs WHERE applied_at LIKE ?", (today + "%",)).fetchone()[0]

    def due_follow_ups(self, days: int) -> list[sqlite3.Row]:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
        return self.db.execute(
            "SELECT * FROM jobs WHERE status='applied' AND followed_up_at IS NULL"
            " AND contact_email IS NOT NULL AND contact_email != '' AND applied_at <= ?",
            (cutoff,)).fetchall()

    def get(self, job_id: str):
        return self.db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()

    def rows(self, where: str = "1=1", args=()) -> list[sqlite3.Row]:
        return self.db.execute(f"SELECT * FROM jobs WHERE {where} ORDER BY first_seen DESC", args).fetchall()
