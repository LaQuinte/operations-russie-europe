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
    conn.commit()


def ensure_db() -> sqlite3.Connection:
    conn = connect()
    init_schema(conn)
    return conn


def row_to_incident(row: sqlite3.Row) -> dict:
    incident = dict(row)
    incident["escalations"] = json.loads(incident.get("escalations") or "[]")
    incident["critical_damage"] = bool(incident.get("critical_damage"))
    return incident
