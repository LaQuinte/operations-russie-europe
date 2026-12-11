"""Accès SQLite. Le schéma est volontairement portable vers PostgreSQL/PostGIS."""

import json
import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "app.db"
SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"


def connect(db_path: Path | None = None) -> sqlite3.Connection:
    path = db_path or DB_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
    _migrate(conn)
    conn.commit()


def _migrate(conn: sqlite3.Connection) -> None:
    """Ajoute les colonnes manquantes sur les bases créées avant leur ajout."""
    cols = {r[1] for r in conn.execute("PRAGMA table_info(incidents)")}
    for col in ("raw_absolute_score", "absolute_score"):
        if col not in cols:
            conn.execute(f"ALTER TABLE incidents ADD COLUMN {col} REAL NOT NULL DEFAULT 0")
    if "actor" not in cols:
        conn.execute("ALTER TABLE incidents ADD COLUMN actor TEXT")
    if "treaties" not in cols:
        conn.execute("ALTER TABLE incidents ADD COLUMN treaties TEXT NOT NULL DEFAULT '[]'")
    if "trajectory" not in cols:
        conn.execute("ALTER TABLE incidents ADD COLUMN trajectory TEXT")
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_incidents_abs_score ON incidents(absolute_score)"
    )


def ensure_db() -> sqlite3.Connection:
    conn = connect()
    init_schema(conn)
    return conn


def row_to_incident(row: sqlite3.Row) -> dict:
    incident = dict(row)
    incident["escalations"] = json.loads(incident.get("escalations") or "[]")
    incident["treaties"] = json.loads(incident.get("treaties") or "[]")
    incident["trajectory"] = json.loads(incident["trajectory"]) if incident.get("trajectory") else None
    incident["critical_damage"] = bool(incident.get("critical_damage"))
    return incident
