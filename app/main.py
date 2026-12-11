"""API FastAPI : incidents, GeoJSON et statistiques agrégées."""

import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import db, scoring, seed
from .taxonomy import ATTRIBUTION_LEVELS, DOMAINS, METHODS


@asynccontextmanager
async def lifespan(app: FastAPI):
    with db.ensure_db() as conn:
        seed.rescore(conn)
        conn.commit()
    yield


app = FastAPI(title="Opérations de la Russie en Europe", version="0.1.0", lifespan=lifespan)

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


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
    sql = "SELECT * FROM incidents"
    if clauses:
        sql += " WHERE " + " AND ".join(clauses)
    sql += " ORDER BY occurred_at DESC"
    return [db.row_to_incident(row) for row in conn.execute(sql, params)]


@app.get("/api/incidents")
def list_incidents(
    domain: str | None = None,
    country: str | None = None,
    attribution: str | None = None,
    min_score: float | None = Query(default=None, ge=0, le=10),
    since: str | None = None,
    until: str | None = None,
):
    if domain and domain not in DOMAINS:
        raise HTTPException(400, f"Domaine inconnu : {domain}")
    if attribution and attribution not in ATTRIBUTION_LEVELS:
        raise HTTPException(400, f"Attribution inconnue : {attribution}")
    with db.ensure_db() as conn:
        incidents = query_incidents(
            conn, domain, country, attribution, min_score, since, until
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
):
    with db.ensure_db() as conn:
        incidents = query_incidents(
            conn, domain, country, attribution, min_score, since, until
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
                "score": i["score"],
                "absolute_score": i["absolute_score"],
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


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
