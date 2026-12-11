from fastapi.testclient import TestClient
import pytest

from app import db, scoring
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
