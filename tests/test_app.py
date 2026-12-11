from fastapi.testclient import TestClient
import uuid

import pytest

from app import db, scoring, seed
from app.ingest import base, gdelt
from app.main import app
from app.seed import insert_incident
from app.seed_data import SEED_INCIDENTS


@pytest.fixture(scope="module")
def client():
    db.DB_PATH.unlink(missing_ok=True)
    conn = db.ensure_db()
    for incident in SEED_INCIDENTS:
        insert_incident(conn, incident)
    conn.commit()
    conn.close()
    return TestClient(app)


class TestScoring:
    def test_base(self):
        r = scoring.compute_score("conflict", 0, 0, False, [], "justice")
        assert r["raw_score"] == 2.0

    def test_assassinat_allemagne(self):
        r = scoring.compute_score("nato_eu", 1, 0, False, [], "justice")
        assert r["components"] == {"W_zone": 3.0, "W_humain": 4.0, "W_escalade": 0.0}
        assert r["raw_score"] == 9.0

    def test_massacre_zone_conflit(self):
        r = scoring.compute_score("conflict", 458, 0, False, [], "officiel")
        assert r["components"] == {"W_zone": 0.0, "W_humain": 6.0, "W_escalade": 0.0}
        assert r["raw_score"] == 8.0
        assert r["score"] == round(8.0 * 0.95, 2)

    def test_incursion_drones_pologne(self):
        r = scoring.compute_score("nato_eu", 0, 0, False, ["interception_armee", "article_4_otan"], "officiel")
        assert r["raw_score"] == 7.0
        assert r["score"] == round(7.0 * 0.95, 2)

    def test_plafond_a_10(self):
        r = scoring.compute_score("nato_eu", 15, 20, True, ["article_4_otan"], "justice")
        assert r["raw_score"] == 10.0

    def test_gravite_absolue(self):
        massacre = scoring.compute_score("conflict", 458, 0, False, [], "officiel")
        assert massacre["absolute_score"] == round(8.0 * 0.95, 2)
        assert massacre["absolute_score"] == massacre["score"]
        assassinat = scoring.compute_score("nato_eu", 1, 0, False, [], "justice")
        assert assassinat["absolute_score"] < assassinat["score"]
        cypher = scoring.compute_score("conflict", 0, 0, False, [], "justice")
        assert cypher["raw_absolute_score"] == cypher["raw_score"]

    def test_multiplicateur_attribution(self):
        confirmed = scoring.compute_score("nato_eu", 2, 0, False, [], "justice")
        disputed = scoring.compute_score("nato_eu", 2, 0, False, [], "dispute")
        assert disputed["score"] < confirmed["score"] == 9.0

    def test_zone_invalide(self):
        with pytest.raises(ValueError):
            scoring.compute_score("mars", 0, 0, False, [], "justice")


class TestApi:
    def test_list(self, client):
        data = client.get("/api/incidents").json()
        assert data["count"] >= 17
        assert all("sources" in i for i in data["incidents"])
        assert all(len(i["sources"]) >= 1 for i in data["incidents"])
        assert all(i["score"] > 0 for i in data["incidents"])
        assert all(i["absolute_score"] > 0 for i in data["incidents"])

    def test_geojson(self, client):
        data = client.get("/api/incidents/geojson").json()
        assert data["type"] == "FeatureCollection"
        props = data["features"][0]["properties"]
        assert "score" in props and "attribution" in props

    def test_filters(self, client):
        data = client.get("/api/incidents", params={"domain": "MILITAIRE"}).json()
        assert data["count"] >= 2
        assert all(i["domain"] == "MILITAIRE" for i in data["incidents"])

    def test_min_score(self, client):
        data = client.get("/api/incidents", params={"min_score": 3.5}).json()
        assert all(i["score"] >= 3.5 for i in data["incidents"])

    def test_bad_domain(self, client):
        assert client.get("/api/incidents", params={"domain": "X"}).status_code == 400

    def test_stats(self, client):
        data = client.get("/api/stats").json()
        assert data["total"] >= 17
        assert data["by_year"][0]["year"] >= "2010"

    def test_scoring_doc(self, client):
        data = client.get("/api/scoring").json()
        assert data["max_score"] == 10


class TestRescoreEtMigration:
    def test_rescore_repare_une_base_perimee(self, tmp_path):
        conn = db.connect(tmp_path / "stale.db")
        db.init_schema(conn)
        bucha = next(i for i in SEED_INCIDENTS if i["id"] == "bucha-2022")
        insert_incident(conn, bucha)
        conn.execute(
            "UPDATE incidents SET score = 0, absolute_score = 0, raw_score = 0, raw_absolute_score = 0"
        )
        conn.commit()

        seed.rescore(conn)
        conn.commit()
        row = conn.execute(
            "SELECT score, absolute_score FROM incidents WHERE id = 'bucha-2022'"
        ).fetchone()
        attendu = round(8.0 * 0.95, 2)
        assert row["score"] == attendu
        assert row["absolute_score"] == attendu
        conn.close()

    def test_migration_ajoute_les_colonnes_sur_une_ancienne_base(self, tmp_path):
        conn = db.connect(tmp_path / "old.db")
        conn.execute(
            """
            CREATE TABLE incidents (
                id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
                occurred_at TEXT NOT NULL, country TEXT NOT NULL, domain TEXT NOT NULL,
                method TEXT NOT NULL, zone TEXT NOT NULL, attribution TEXT NOT NULL,
                raw_score REAL NOT NULL, score REAL NOT NULL
            )
            """
        )
        conn.commit()

        db.init_schema(conn)
        cols = {r[1] for r in conn.execute("PRAGMA table_info(incidents)")}
        assert {"raw_absolute_score", "absolute_score"} <= cols
        conn.close()


class TestIngestion:
    ARTICLES = [
        {
            "url": "https://example.org/sabotage-baltique",
            "title": "New damage to undersea cable in the Baltic Sea suspected",
            "seendate": "20261128T143000Z",
            "domain": "example.org",
            "language": "eng",
            "sourcecountry": "FR",
        }
    ]

    def test_gdelt_mapping(self):
        raw = gdelt.to_raw(self.ARTICLES[0])
        assert raw.connector == "gdelt"
        assert raw.published_at == "2026-11-28"
        assert raw.publisher == "example.org"
        assert raw.dedup_hash.startswith("") and len(raw.dedup_hash) == 64

    def test_dedup_staging(self, tmp_path):
        conn = db.connect(tmp_path / "staging.db")
        db.init_schema(conn)
        raw = gdelt.to_raw(self.ARTICLES[0])
        assert base.stage(conn, raw) is True
        assert base.stage(conn, raw) is False
        count = conn.execute("SELECT COUNT(*) FROM staging_incidents").fetchone()[0]
        assert count == 1
        conn.close()

    def _stage_candidate(self, conn):
        article = {**self.ARTICLES[0], "url": f"{self.ARTICLES[0]['url']}?{uuid.uuid4()}"}
        raw = gdelt.to_raw(article)
        base.stage(conn, raw)
        conn.commit()
        return conn.execute(
            "SELECT id FROM staging_incidents WHERE dedup_hash = ?", (raw.dedup_hash,)
        ).fetchone()[0]

    def test_validate_promote_en_incident(self, client):
        with db.ensure_db() as conn:
            staging_id = self._stage_candidate(conn)
        res = client.post(
            f"/api/staging/{staging_id}/validate",
            json={
                "domain": "MARITIME_INFRA",
                "method": "COUPURE_CABLE",
                "zone": "nato_eu",
                "critical_damage": True,
                "country": "Suède",
                "lat": 55.9,
                "lon": 19.5,
            },
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["status"] == "validated"
        assert body["score"] > 0

        incidents = client.get("/api/incidents").json()["incidents"]
        promoted = next(i for i in incidents if i["id"] == body["incident_id"])
        assert promoted["domain"] == "MARITIME_INFRA"
        assert promoted["sources"][0]["url"].startswith(self.ARTICLES[0]["url"])

    def test_validate_sans_domaine_rejete(self, client):
        with db.ensure_db() as conn:
            staging_id = self._stage_candidate(conn)
        res = client.post(
            f"/api/staging/{staging_id}/validate",
            json={"domain": "INEXISTANT", "method": "FIMI", "zone": "nato_eu"},
        )
        assert res.status_code == 400

    def test_validate_deux_fois_conflit(self, client):
        with db.ensure_db() as conn:
            staging_id = self._stage_candidate(conn)
        payload = {"domain": "INFORMATION", "method": "FIMI", "zone": "nato_eu"}
        assert client.post(f"/api/staging/{staging_id}/validate", json=payload).status_code == 200
        assert client.post(f"/api/staging/{staging_id}/validate", json=payload).status_code == 409

    def test_reject(self, client):
        with db.ensure_db() as conn:
            staging_id = self._stage_candidate(conn)
        assert client.post(f"/api/staging/{staging_id}/reject").status_code == 200
        row = client.get("/api/staging?status=rejected").json()["candidates"][0]
        assert row["id"] == staging_id and row["status"] == "rejected"
