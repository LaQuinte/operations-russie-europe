"""API FastAPI : incidents, GeoJSON et statistiques agrégées."""

import json
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import db, scoring, seed
from .seed_data import SEED_INCIDENTS
from .taxonomy import ATTRIBUTION_LEVELS, DOMAINS, METHODS


@asynccontextmanager
async def lifespan(app: FastAPI):
    with db.ensure_db() as conn:
        for incident in SEED_INCIDENTS:
            seed.insert_incident(conn, incident)
        seed.rescore(conn)
        conn.commit()
    yield


app = FastAPI(title="Opérations de la Russie en Europe", version="0.1.0", lifespan=lifespan)

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


@app.middleware("http")
async def no_cache_static(request, call_next):
    """Force la revalidation de l'app et des assets (etags) : évite les mélanges
    de versions entre index.html et app.js mis en cache par le navigateur."""
    response = await call_next(request)
    path = request.url.path
    if path == "/" or path.startswith("/static"):
        response.headers["Cache-Control"] = "no-cache"
    return response


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


def query_incidents(
    conn: sqlite3.Connection,
    domain: str | None = None,
    country: str | None = None,
    attribution: str | None = None,
    min_score: float | None = None,
    since: str | None = None,
    until: str | None = None,
    q: str | None = None,
    zone: str | None = None,
    has_deaths: bool = False,
):
    clauses = []
    params: list = []
    if domain:
        clauses.append("domain = ?")
        params.append(domain)
    if country:
        clauses.append("country LIKE ?")
        params.append(f"%{country}%")
    if attribution:
        clauses.append("attribution = ?")
        params.append(attribution)
    if min_score is not None:
        clauses.append("score >= ?")
        params.append(min_score)
    if since:
        clauses.append("occurred_at >= ?")
        params.append(since)
    if until:
        clauses.append("occurred_at <= ?")
        params.append(until)
    if zone:
        clauses.append("zone = ?")
        params.append(zone)
    if has_deaths:
        clauses.append("dead > 0")
    if q:
        for token in (t for t in q.split() if t):
            like = f"%{token}%"
            clauses.append(
                "(title LIKE ? OR description LIKE ? OR country LIKE ? OR method LIKE ?)"
            )
            params.extend([like, like, like, like])
    sql = "SELECT * FROM incidents"
    if clauses:
        sql += " WHERE " + " AND ".join(clauses)
    sql += " ORDER BY occurred_at DESC"
    return [with_components(db.row_to_incident(row)) for row in conn.execute(sql, params)]


def with_components(incident: dict) -> dict:
    """Expose le détail de calcul de la gravité pour l'audit côté client."""
    incident["components"] = {
        "W_zone": scoring.w_zone(incident["zone"]),
        "W_humain": scoring.w_humain(
            incident["dead"], incident["wounded"], incident["critical_damage"]
        ),
        "W_escalade": scoring.w_escalade(incident["escalations"]),
        "attribution_multiplier": scoring.attribution_multiplier(incident["attribution"]),
    }
    return incident


@app.get("/api/incidents")
def list_incidents(
    domain: str | None = None,
    country: str | None = None,
    attribution: str | None = None,
    min_score: float | None = Query(default=None, ge=0, le=10),
    since: str | None = None,
    until: str | None = None,
    q: str | None = None,
    zone: str | None = None,
    has_deaths: bool = False,
):
    if domain and domain not in DOMAINS:
        raise HTTPException(400, f"Domaine inconnu : {domain}")
    if attribution and attribution not in ATTRIBUTION_LEVELS:
        raise HTTPException(400, f"Attribution inconnue : {attribution}")
    if zone and zone not in scoring.taxonomy.ZONES:
        raise HTTPException(400, f"Zone inconnue : {zone}")
    with db.ensure_db() as conn:
        incidents = query_incidents(
            conn, domain, country, attribution, min_score, since, until,
            q=q, zone=zone, has_deaths=has_deaths,
        )
        source_rows = conn.execute(
            """SELECT s.*, isx.incident_id FROM sources s
               JOIN incident_sources isx ON isx.source_id = s.id"""
        ).fetchall()
    sources_by_incident: dict[str, list] = {}
    for row in source_rows:
        sources_by_incident.setdefault(row["incident_id"], []).append(
            {
                "url": row["url"],
                "publisher": row["publisher"],
                "title": row["title"],
            }
        )
    for incident in incidents:
        incident["sources"] = sources_by_incident.get(incident["id"], [])
    return {"count": len(incidents), "incidents": incidents}


@app.get("/api/incidents/geojson")
def incidents_geojson(
    domain: str | None = None,
    country: str | None = None,
    attribution: str | None = None,
    min_score: float | None = Query(default=None, ge=0, le=10),
    since: str | None = None,
    until: str | None = None,
    q: str | None = None,
    zone: str | None = None,
    has_deaths: bool = False,
):
    with db.ensure_db() as conn:
        incidents = query_incidents(
            conn, domain, country, attribution, min_score, since, until,
            q=q, zone=zone, has_deaths=has_deaths,
        )
    features = [
        {
            "type": "Feature",
            "geometry": {
                "type": "Point",
                "coordinates": [i["lon"], i["lat"]],
            },
            "properties": {
                "id": i["id"],
                "title": i["title"],
                "description": i["description"],
                "date": i["occurred_at"],
                "country": i["country"],
                "domain": i["domain"],
                "method": i["method"],
                "zone": i["zone"],
                "dead": i["dead"],
                "wounded": i["wounded"],
                "critical_damage": i["critical_damage"],
                "escalations": i["escalations"],
                "attribution": i["attribution"],
                "actor": i["actor"],
                "treaties": i["treaties"],
                "trajectory": i["trajectory"],
                "score": i["score"],
                "absolute_score": i["absolute_score"],
                "components": i["components"],
            },
        }
        for i in incidents
        if i["lat"] is not None and i["lon"] is not None
    ]
    return {"type": "FeatureCollection", "features": features}


@app.get("/api/stats")
def stats():
    with db.ensure_db() as conn:
        rows = conn.execute(
            """SELECT domain, COUNT(*) as n, AVG(score) as avg_score,
                      SUM(dead) as dead FROM incidents GROUP BY domain"""
        ).fetchall()
        by_year = conn.execute(
            "SELECT substr(occurred_at, 1, 4) as year, COUNT(*) as n "
            "FROM incidents GROUP BY year ORDER BY year"
        ).fetchall()
        total = conn.execute("SELECT COUNT(*) FROM incidents").fetchone()[0]
    return {
        "total": total,
        "by_domain": [dict(r) for r in rows],
        "by_year": [dict(r) for r in by_year],
    }


@app.get("/api/scoring")
def scoring_doc():
    return {
        "formula": "Score = min(10, 2 + W_zone + W_humain + W_escalade) × multiplicateur",
        "formula_absolute": "Gravité absolue = min(10, 2 + W_humain + W_escalade) × multiplicateur (sans W_zone)",
        "zones": {k: v["weight"] for k, v in scoring.taxonomy.ZONES.items()},
        "human": {"aucun": 0, "blesses_ou_critique": 2, "deces": 4, "plus_de_10_deces": 6},
        "escalation_flags": scoring.taxonomy.ESCALATION_FLAGS,
        "attribution_multipliers": {
            k: v["multiplier"] for k, v in ATTRIBUTION_LEVELS.items()
        },
        "max_score": scoring.taxonomy.MAX_SCORE,
    }


class ValidateBody(BaseModel):
    """Champs fixés par le validateur lors de la promotion d'un candidat."""

    domain: str
    method: str
    zone: str
    attribution: str = "dispute"
    title: str | None = None
    description: str | None = None
    occurred_at: str | None = None
    country: str | None = None
    lat: float | None = None
    lon: float | None = None
    dead: int = 0
    wounded: int = 0
    critical_damage: bool = False
    escalations: list[str] = []


def _get_staging(conn: sqlite3.Connection, staging_id: int) -> sqlite3.Row:
    row = conn.execute(
        "SELECT * FROM staging_incidents WHERE id = ?", (staging_id,)
    ).fetchone()
    if row is None:
        raise HTTPException(404, f"Candidat de staging inconnu : {staging_id}")
    return row


@app.get("/api/staging")
def list_staging(status: str = "pending"):
    if status not in ("pending", "validated", "rejected"):
        raise HTTPException(400, f"Statut inconnu : {status}")
    with db.ensure_db() as conn:
        rows = conn.execute(
            "SELECT * FROM staging_incidents WHERE status = ? ORDER BY ingested_at DESC",
            (status,),
        ).fetchall()
    return {
        "count": len(rows),
        "candidates": [
            {
                **dict(r),
                "payload": json.loads(r["payload"] or "{}"),
            }
            for r in rows
        ],
    }


@app.post("/api/staging/{staging_id}/validate")
def validate_staging(staging_id: int, body: ValidateBody):
    with db.ensure_db() as conn:
        row = _get_staging(conn, staging_id)
        if body.domain not in DOMAINS:
            raise HTTPException(400, f"Domaine inconnu : {body.domain}")
        if body.domain not in METHODS or body.method not in METHODS[body.domain]:
            raise HTTPException(400, f"Méthode inconnue pour {body.domain} : {body.method}")
        if body.zone not in scoring.taxonomy.ZONES:
            raise HTTPException(400, f"Zone inconnue : {body.zone}")
        if body.attribution not in ATTRIBUTION_LEVELS:
            raise HTTPException(400, f"Attribution inconnue : {body.attribution}")
        unknown_escalations = set(body.escalations) - set(scoring.taxonomy.ESCALATION_FLAGS)
        if unknown_escalations:
            raise HTTPException(400, f"Flags d'escalade inconnus : {sorted(unknown_escalations)}")
        if row["status"] != "pending":
            raise HTTPException(409, f"Candidat déjà traité ({row['status']})")

        payload = json.loads(row["payload"] or "{}")
        incident = {
            "id": f"stg-{row['dedup_hash'][:12]}",
            "title": body.title or row["title"],
            "description": body.description or row["description"] or payload.get("title", ""),
            "occurred_at": body.occurred_at or row["occurred_at"],
            "country": body.country or row["country"] or "",
            "lat": body.lat,
            "lon": body.lon,
            "domain": body.domain,
            "method": body.method,
            "zone": body.zone,
            "dead": body.dead,
            "wounded": body.wounded,
            "critical_damage": body.critical_damage,
            "escalations": body.escalations,
            "attribution": body.attribution,
            "sources": [
                {
                    "publisher": row["source_publisher"] or row["connector"],
                    "title": row["title"],
                    "url": row["source_url"],
                }
            ],
        }
        if not incident["occurred_at"]:
            raise HTTPException(422, "occurred_at requis (absent de la source brute)")
        seed.insert_incident(conn, incident)
        scores = conn.execute(
            "SELECT score, absolute_score FROM incidents WHERE id = ?", (incident["id"],)
        ).fetchone()
        conn.execute(
            """UPDATE staging_incidents SET status = 'validated', incident_id = ?,
               decided_at = datetime('now') WHERE id = ?""",
            (incident["id"], staging_id),
        )
        conn.commit()
    return {
        "status": "validated",
        "incident_id": incident["id"],
        "score": scores["score"],
        "absolute_score": scores["absolute_score"],
    }


@app.post("/api/staging/{staging_id}/reject")
def reject_staging(staging_id: int):
    with db.ensure_db() as conn:
        _get_staging(conn, staging_id)
        conn.execute(
            """UPDATE staging_incidents SET status = 'rejected',
               decided_at = datetime('now') WHERE id = ?""",
            (staging_id,),
        )
        conn.commit()
    return {"status": "rejected"}


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
