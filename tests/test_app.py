from fastapi.testclient import TestClient
import json
import sys
import urllib.error
import uuid

import pytest

from app import db, scoring, seed
from app.ingest import acled, base, gdelt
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
    def test_no_cache_sur_le_front(self, client):
        for path in ("/", "/static/app.js", "/static/style.css"):
            response = client.get(path)
            assert response.headers["cache-control"] == "no-cache", path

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

    def test_recherche_plein_texte(self, client):
        data = client.get("/api/incidents", params={"q": "Novitchok"}).json()
        ids = {i["id"] for i in data["incidents"]}
        assert {"salisbury-2018", "amesbury-2018"} <= ids
        vide = client.get("/api/incidents", params={"q": "xkcd ImpossibleMot"}).json()
        assert vide["count"] == 0

    def test_filtre_zone_et_letal(self, client):
        data = client.get(
            "/api/incidents", params={"zone": "nato_eu", "has_deaths": True}
        ).json()
        assert data["count"] > 0
        assert all(i["zone"] == "nato_eu" and i["dead"] > 0 for i in data["incidents"])
        assert client.get("/api/incidents", params={"zone": "mars"}).status_code == 400

    def test_components_exposes(self, client):
        data = client.get("/api/incidents").json()
        khangoshvili = next(i for i in data["incidents"] if i["id"] == "khangoshvili-2019")
        assert khangoshvili["components"] == {
            "W_zone": 3.0,
            "W_humain": 4.0,
            "W_escalade": 0.0,
            "attribution_multiplier": 1.0,
        }
        geo = client.get("/api/incidents/geojson").json()
        assert geo["features"][0]["properties"]["components"]["W_zone"] in (0.0, 2.0, 3.0)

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
        assert {"raw_absolute_score", "absolute_score", "actor", "treaties", "trajectory"} <= cols
        conn.close()


class TestLot2Donnees:
    def test_jeu_seed_enrichi(self):
        for incident in SEED_INCIDENTS:
            assert isinstance(incident.get("actor"), str) and incident["actor"].strip()
            assert isinstance(incident.get("treaties"), list)
        assert sum(1 for i in SEED_INCIDENTS if i.get("trajectory")) >= 3

    def test_champs_exposes_par_api(self, client):
        data = client.get("/api/incidents").json()
        mh17 = next(i for i in data["incidents"] if i["id"] == "mh17-2014")
        assert "brigade" in mh17["actor"]
        assert isinstance(mh17["treaties"], list) and len(mh17["treaties"]) >= 2
        assert isinstance(mh17["trajectory"], list)
        assert len(mh17["trajectory"][0]) == 2
        nord_stream = next(i for i in data["incidents"] if i["id"] == "nord-stream-2022")
        assert nord_stream["trajectory"] is None

        geo = client.get("/api/incidents/geojson").json()
        props = next(f["properties"] for f in geo["features"] if f["properties"]["id"] == "mh17-2014")
        assert props["actor"] == mh17["actor"]
        assert props["trajectory"] == mh17["trajectory"]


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


class TestScoringPaliers:
    def test_paliers_w_humain(self):
        cas = [
            ((0, 0, False), 0.0),
            ((0, 3, False), 2.0),
            ((0, 0, True), 2.0),
            ((1, 0, False), 4.0),
            ((10, 0, False), 4.0),
            ((11, 0, False), 6.0),
            ((500, 20, True), 6.0),
        ]
        for (dead, wounded, critical), attendu in cas:
            assert scoring.w_humain(dead, wounded, critical) == attendu, (dead, wounded, critical)

    def test_escalade_flag_inconnu(self):
        with pytest.raises(ValueError):
            scoring.compute_score("nato_eu", 0, 0, False, ["declaration_guerre"], "officiel")

    def test_attribution_inconnue(self):
        with pytest.raises(ValueError):
            scoring.compute_score("nato_eu", 0, 0, False, [], "on_dit_que")

    def test_ordre_multiplicateurs(self):
        def score(attr):
            return scoring.compute_score("nato_eu", 1, 0, False, [], attr)["score"]
        assert score("justice") > score("officiel") > score("faisceau_d_indices") > score("dispute")

    def test_escalade_compte_une_seule_fois(self):
        un_flag = scoring.compute_score("conflict", 0, 0, False, ["article_4_otan"], "justice")
        trois_flags = scoring.compute_score(
            "conflict", 0, 0, False,
            ["article_4_otan", "interception_armee", "violation_traite"], "justice",
        )
        assert trois_flags["raw_score"] == un_flag["raw_score"]


class TestTaxonomie:
    def test_methode_rattachee_a_un_domaine(self):
        from app import taxonomy
        for domain, methods in taxonomy.METHODS.items():
            assert domain in taxonomy.DOMAINS, domain
            assert methods, f"aucune méthode pour {domain}"
        tous = {m for methods in taxonomy.METHODS.values() for m in methods}
        assert len(tous) == sum(len(v) for v in taxonomy.METHODS.values()), "méthode dupliquée entre domaines"

    def test_zones_et_attributions_completes(self):
        from app import taxonomy
        for zone in taxonomy.ZONES.values():
            assert "weight" in zone and "label" in zone
        for attr in taxonomy.ATTRIBUTION_LEVELS.values():
            assert 0 < attr["multiplier"] <= 1.0 and "label" in attr


class TestGdeltParsing:
    def test_parse_seen_date_invalide(self):
        assert gdelt.parse_seen_date(None) is None
        assert gdelt.parse_seen_date("") is None
        assert gdelt.parse_seen_date("garbage") is None
        assert gdelt.parse_seen_date("20260115T093000Z") == "2026-01-15"

    def test_to_raw_sans_date(self):
        raw = gdelt.to_raw({"url": "https://example.org/a", "title": "T"})
        assert raw.published_at is None
        assert raw.title == "T"

    def test_fetch_sans_reseau(self, monkeypatch):
        import io
        fixture = json.dumps({"articles": [
            {"url": "https://example.org/x", "title": "X",
             "seendate": "20261210T000000Z", "domain": "example.org"}
        ]}).encode()
        class FakeResponse(io.BytesIO):
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False
        captured = {}
        def fake_urlopen(request, timeout=0):
            captured["url"] = request.full_url
            return FakeResponse(fixture)
        monkeypatch.setattr(gdelt.urllib.request, "urlopen", fake_urlopen)
        raws = gdelt.collect(timespan="3d", maxrecords=10)
        assert len(raws) == 1
        assert raws[0].published_at == "2026-12-10"
        assert "timespan=3d" in captured["url"]

    def test_cli_ingestion(self, tmp_path, monkeypatch, capsys):
        from app.ingest import __main__ as cli
        monkeypatch.setattr(sys, "argv", ["ingest", "--source", "gdelt"])
        monkeypatch.setattr(db, "DB_PATH", tmp_path / "cli.db")
        monkeypatch.setattr(
            cli.gdelt, "collect",
            lambda *a, **k: [gdelt.to_raw({
                "url": "https://example.org/cli-test", "title": "CLI test",
                "seendate": "20261209T000000Z", "domain": "example.org",
            })],
        )
        cli.main()
        out = capsys.readouterr().out
        assert "1 nouveaux en attente" in out

    def test_fetch_reapres_429(self, monkeypatch, capsys):
        import io
        import urllib.error
        fixture = json.dumps({"articles": [
            {"url": "https://example.org/ok", "title": "OK",
             "seendate": "20261210T000000Z", "domain": "example.org"}
        ]}).encode()
        appels = {"n": 0}

        def fake_urlopen(request, timeout=0):
            appels["n"] += 1
            if appels["n"] < 3:
                raise urllib.error.HTTPError(request.full_url, 429, "Too Many Requests", None, None)
            return io.BytesIO(fixture)

        monkeypatch.setattr(gdelt.urllib.request, "urlopen", fake_urlopen)
        monkeypatch.setattr(gdelt.time, "sleep", lambda s: None)
        assert gdelt.fetch() == json.loads(fixture)["articles"]
        assert appels["n"] == 3
        assert "429" in capsys.readouterr().out

    def test_fetch_echec_definitif_429(self, monkeypatch):
        import urllib.error

        def fake_urlopen(request, timeout=0):
            raise urllib.error.HTTPError(request.full_url, 429, "Too Many Requests", None, None)

        monkeypatch.setattr(gdelt.urllib.request, "urlopen", fake_urlopen)
        monkeypatch.setattr(gdelt.time, "sleep", lambda s: None)
        with pytest.raises(RuntimeError, match="429"):
            gdelt.fetch()

    def test_fetch_autre_erreur_http_pas_de_retry(self, monkeypatch):
        import urllib.error

        def fake_urlopen(request, timeout=0):
            raise urllib.error.HTTPError(request.full_url, 403, "Forbidden", None, None)

        monkeypatch.setattr(gdelt.urllib.request, "urlopen", fake_urlopen)
        with pytest.raises(RuntimeError, match="403"):
            gdelt.fetch()

    def test_retry_after_en_secondes_est_respecte(self):
        error = urllib.error.HTTPError(
            "https://example.org", 429, "Too Many Requests",
            hdrs={"Retry-After": "7"}, fp=None,
        )
        assert gdelt.retry_after_seconds(error) == 7

    def test_retry_after_en_date_http(self):
        from email.utils import format_datetime
        from datetime import datetime, timedelta, timezone
        dans_30s = format_datetime(datetime.now(timezone.utc) + timedelta(seconds=30))
        error = urllib.error.HTTPError(
            "https://example.org", 429, "Too Many Requests",
            hdrs={"Retry-After": dans_30s}, fp=None,
        )
        wait = gdelt.retry_after_seconds(error)
        assert wait is not None and 20 <= wait <= 30

    def test_retry_after_absent_ou_invalide(self):
        sans_header = urllib.error.HTTPError("https://example.org", 429, "x", hdrs={}, fp=None)
        assert gdelt.retry_after_seconds(sans_header) is None
        borne = urllib.error.HTTPError(
            "https://example.org", 429, "x", hdrs={"Retry-After": "9999"}, fp=None,
        )
        assert gdelt.retry_after_seconds(borne) == 120
        invalide = urllib.error.HTTPError(
            "https://example.org", 429, "x", hdrs={"Retry-After": "pas-une-date"}, fp=None,
        )
        assert gdelt.retry_after_seconds(invalide) is None

    def test_fetch_corps_vide_puis_succes(self, monkeypatch, capsys):
        import io
        fixture = json.dumps({"articles": [{"url": "https://example.org/ok", "title": "OK"}]}).encode()
        appels = {"n": 0}

        def fake_urlopen(request, timeout=0):
            appels["n"] += 1
            return io.BytesIO(b"" if appels["n"] == 1 else fixture)

        monkeypatch.setattr(gdelt.urllib.request, "urlopen", fake_urlopen)
        monkeypatch.setattr(gdelt.time, "sleep", lambda s: None)
        assert gdelt.fetch() == json.loads(fixture)["articles"]
        assert appels["n"] == 2
        assert "illisible" in capsys.readouterr().out

    def test_fetch_corps_html_echec_definitif(self, monkeypatch):
        import io

        def fake_urlopen(request, timeout=0):
            return io.BytesIO(b"<html>Please try again later</html>")

        monkeypatch.setattr(gdelt.urllib.request, "urlopen", fake_urlopen)
        monkeypatch.setattr(gdelt.time, "sleep", lambda s: None)
        with pytest.raises(RuntimeError, match="non JSON.*Please try again later"):
            gdelt.fetch()


class TestAcled:
    EVENT = {
        "event_id_cnty": "POL12345",
        "event_date": "2026-12-08",
        "event_type": "Air/drone strike",
        "sub_event_type": "Drone strike",
        "actor1": "Russia: Armed Forces (2014-)",
        "actor2": "Military of Poland (2015-)",
        "country": "Poland",
        "location": "Bialystok",
        "latitude": "53.13",
        "longitude": "23.16",
        "fatalities": "2",
        "notes": "Russian drones struck an infrastructure site.",
        "source": "Reuters",
    }

    def test_mapping_et_zone_proposee(self):
        raw = acled.to_raw(self.EVENT)
        assert raw.connector == "acled"
        assert raw.external_id == "POL12345"
        assert raw.published_at == "2026-12-08"
        assert raw.payload["proposed_zone"] == "nato_eu"
        assert raw.payload["original_source"] == "Reuters"

    def test_filtre_acteur_russe(self):
        assert acled.is_russian_operation(self.EVENT) is True
        autre = {**self.EVENT, "actor1": "Military of Ukraine (2014-)", "actor2": ""}
        assert acled.is_russian_operation(autre) is False

    def test_guess_zone(self):
        assert acled.guess_zone("Estonia") == "nato_eu"
        assert acled.guess_zone("Moldova") == "third_country"
        assert acled.guess_zone("Ukraine") == "conflict"
        assert acled.guess_zone("Brésil") is None
        assert acled.guess_zone(None) is None

    def test_credentials_manquants(self, monkeypatch):
        monkeypatch.delenv("ACLED_EMAIL", raising=False)
        monkeypatch.delenv("ACLED_KEY", raising=False)
        monkeypatch.delenv("ACLED_PASSWORD", raising=False)
        with pytest.raises(RuntimeError, match="Identifiants ACLED manquants"):
            acled.fetch()

    def test_fetch_avec_cle(self, monkeypatch):
        import io
        fixture = json.dumps({"status": "success", "data": [self.EVENT]}).encode()
        captured = {}

        class FakeResponse(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        def fake_urlopen(request, timeout=0):
            captured["url"] = request.full_url
            captured["headers"] = dict(request.header_items())
            return FakeResponse(fixture)

        monkeypatch.setenv("ACLED_EMAIL", "user@example.org")
        monkeypatch.setenv("ACLED_KEY", "secret-key")
        monkeypatch.delenv("ACLED_PASSWORD", raising=False)
        monkeypatch.setattr(acled.urllib.request, "urlopen", fake_urlopen)

        events = acled.fetch(days=15)
        assert events[0]["event_id_cnty"] == "POL12345"
        assert "key=secret-key" in captured["url"]
        assert "email=user%40example.org" in captured["url"]
        assert "Authorization" not in captured["headers"]

    def test_collect_filtre_les_non_russes(self, monkeypatch):
        non_russe = {**self.EVENT, "event_id_cnty": "UKR999", "actor1": "Military of Ukraine (2014-)"}
        monkeypatch.setenv("ACLED_EMAIL", "user@example.org")
        monkeypatch.setenv("ACLED_KEY", "secret-key")
        monkeypatch.delenv("ACLED_PASSWORD", raising=False)
        monkeypatch.setattr(acled, "fetch", lambda *a, **k: [self.EVENT, non_russe])
        raws = acled.collect(timespan="7d")
        assert len(raws) == 1
        assert raws[0].external_id == "POL12345"


class TestStagingErreurs:
    def test_validate_id_inconnu(self, client):
        assert client.post(
            "/api/staging/999999/validate",
            json={"domain": "CYBER", "method": "FIMI", "zone": "nato_eu"},
        ).status_code == 404
        assert client.post("/api/staging/999999/reject").status_code == 404

    def test_list_staging_statut_inconnu(self, client):
        assert client.get("/api/staging?status=bizarre").status_code == 400

    def test_validate_sans_date_requiert_occurred_at(self, client):
        with db.ensure_db() as conn:
            raw = gdelt.to_raw({"url": "https://example.org/sans-date", "title": "Sans date"})
            base.stage(conn, raw)
            conn.commit()
            staging_id = conn.execute(
                "SELECT id FROM staging_incidents WHERE dedup_hash = ?", (raw.dedup_hash,)
            ).fetchone()[0]
        res = client.post(
            f"/api/staging/{staging_id}/validate",
            json={"domain": "INFORMATION", "method": "FIMI", "zone": "nato_eu"},
        )
        assert res.status_code == 422

    def test_validate_escalade_inconnue(self, client):
        with db.ensure_db() as conn:
            raw = gdelt.to_raw({"url": "https://example.org/esc", "title": "Esc",
                                "seendate": "20261201T000000Z"})
            base.stage(conn, raw)
            conn.commit()
            staging_id = conn.execute(
                "SELECT id FROM staging_incidents WHERE dedup_hash = ?", (raw.dedup_hash,)
            ).fetchone()[0]
        res = client.post(
            f"/api/staging/{staging_id}/validate",
            json={"domain": "CYBER", "method": "FIMI", "zone": "nato_eu",
                  "escalations": ["mauvais_flag"]},
        )
        assert res.status_code == 400
