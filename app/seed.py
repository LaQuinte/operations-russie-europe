"""Initialisation de la base : création du schéma et insertion des incidents."""

import argparse
import json

from . import db, scoring
from .seed_data import SEED_INCIDENTS


def upsert_source(conn, source: dict) -> int:
    cur = conn.execute(
        """
        INSERT INTO sources (url, publisher, title) VALUES (?, ?, ?)
        ON CONFLICT(url) DO UPDATE SET publisher = excluded.publisher,
                                       title = excluded.title
        """,
        (source["url"], source["publisher"], source.get("title")),
    )
    cur = conn.execute("SELECT id FROM sources WHERE url = ?", (source["url"],))
    return cur.fetchone()[0]


def insert_incident(conn, incident: dict) -> None:
    result = scoring.compute_score(
        incident["zone"],
        incident.get("dead", 0),
        incident.get("wounded", 0),
        incident.get("critical_damage", False),
        incident.get("escalations", []),
        incident["attribution"],
    )
    conn.execute(
        """
        INSERT INTO incidents (id, title, description, occurred_at, country, lat, lon,
                               domain, method, zone, dead, wounded, critical_damage,
                               escalations, attribution, actor, treaties, trajectory,
                               raw_score, score, raw_absolute_score, absolute_score)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET title = excluded.title,
                                      description = excluded.description,
                                      occurred_at = excluded.occurred_at,
                                      country = excluded.country,
                                      lat = excluded.lat,
                                      lon = excluded.lon,
                                      domain = excluded.domain,
                                      method = excluded.method,
                                      zone = excluded.zone,
                                      dead = excluded.dead,
                                      wounded = excluded.wounded,
                                      critical_damage = excluded.critical_damage,
                                      escalations = excluded.escalations,
                                      attribution = excluded.attribution,
                                      actor = excluded.actor,
                                      treaties = excluded.treaties,
                                      trajectory = excluded.trajectory,
                                      raw_score = excluded.raw_score,
                                      score = excluded.score,
                                      raw_absolute_score = excluded.raw_absolute_score,
                                      absolute_score = excluded.absolute_score,
                                      updated_at = datetime('now')
        """,
        (
            incident["id"],
            incident["title"],
            incident["description"],
            incident["occurred_at"],
            incident["country"],
            incident.get("lat"),
            incident.get("lon"),
            incident["domain"],
            incident["method"],
            incident["zone"],
            incident.get("dead", 0),
            incident.get("wounded", 0),
            int(incident.get("critical_damage", False)),
            json.dumps(incident.get("escalations", [])),
            incident["attribution"],
            incident.get("actor"),
            json.dumps(incident.get("treaties", [])),
            json.dumps(incident["trajectory"]) if incident.get("trajectory") else None,
            result["raw_score"],
            result["score"],
            result["raw_absolute_score"],
            result["absolute_score"],
        ),
    )
    for source in incident.get("sources", []):
        source_id = upsert_source(conn, source)
        conn.execute(
            "INSERT OR IGNORE INTO incident_sources (incident_id, source_id) VALUES (?, ?)",
            (incident["id"], source_id),
        )


def rescore(conn) -> None:
    """Recalcule les scores de tous les incidents (attribution ou bilan humain révisés)."""
    rows = conn.execute(
        "SELECT id, zone, dead, wounded, critical_damage, escalations, attribution FROM incidents"
    ).fetchall()
    for row in rows:
        result = scoring.compute_score(
            row["zone"],
            row["dead"],
            row["wounded"],
            bool(row["critical_damage"]),
            json.loads(row["escalations"] or "[]"),
            row["attribution"],
        )
        conn.execute(
            """UPDATE incidents SET raw_score = ?, score = ?,
               raw_absolute_score = ?, absolute_score = ?, updated_at = datetime('now')
               WHERE id = ?""",
            (result["raw_score"], result["score"], result["raw_absolute_score"],
             result["absolute_score"], row["id"]),
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Initialise ou met à jour la base")
    parser.add_argument("--rescore", action="store_true", help="recalcule tous les scores")
    args = parser.parse_args()

    conn = db.ensure_db()
    if args.rescore:
        rescore(conn)
    for incident in SEED_INCIDENTS:
        insert_incident(conn, incident)
    conn.commit()
    count = conn.execute("SELECT COUNT(*) FROM incidents").fetchone()[0]
    print(f"Base initialisée : {count} incidents, sources incluses.")
    conn.close()


if __name__ == "__main__":
    main()
