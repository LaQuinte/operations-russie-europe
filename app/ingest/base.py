"""Infrastructure commune des connecteurs d'ingestion.

Chaque connecteur transforme des données brutes tierces en RawIncident.
Les candidats sont écrits dans staging_incidents (status='pending') et ne
deviennent des incidents de la carte qu'après validation humaine.
"""

import hashlib
import json
import sqlite3
from dataclasses import dataclass, field


@dataclass
class RawIncident:
    """Candidat brut issu d'une source tierce, avant validation."""

    connector: str
    external_id: str
    title: str
    url: str
    publisher: str | None = None
    published_at: str | None = None
    description: str = ""
    country: str | None = None
    payload: dict = field(default_factory=dict)

    @property
    def dedup_hash(self) -> str:
        return hashlib.sha256(
            f"{self.connector}:{self.external_id}".encode("utf-8")
        ).hexdigest()


def stage(conn: sqlite3.Connection, raw: RawIncident) -> bool:
    """Insère le candidat en staging. Retourne False si déjà présent (dédup)."""
    cur = conn.execute(
        """
        INSERT OR IGNORE INTO staging_incidents
            (dedup_hash, connector, external_id, title, description, occurred_at,
             country, source_url, source_publisher, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            raw.dedup_hash,
            raw.connector,
            raw.external_id,
            raw.title,
            raw.description,
            raw.published_at,
            raw.country,
            raw.url,
            raw.publisher,
            json.dumps(raw.payload, ensure_ascii=False),
        ),
    )
    return cur.rowcount > 0


def stage_many(conn: sqlite3.Connection, raws: list[RawIncident]) -> tuple[int, int]:
    inserted = sum(1 for raw in raws if stage(conn, raw))
    return inserted, len(raws) - inserted
