import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, initSchema } from "../src/db.js";
import { buildApp } from "../src/server.js";
import { insertIncident, rescore } from "../src/seed.js";
import { SEED_INCIDENTS } from "../src/seedData.js";
import type { FastifyInstance } from "fastify";

interface TestResponse {
  statusCode: number;
  body: string;
  headers: Record<string, unknown>;
}

let app: FastifyInstance;
let staticDir: string;

beforeAll(async () => {
  staticDir = mkdtempSync(join(tmpdir(), "op-russie-static-"));
  writeFileSync(join(staticDir, "index.html"), "<html>front</html>");
  writeFileSync(join(staticDir, "app.js"), "console.log(1);");
  writeFileSync(join(staticDir, "style.css"), "body{}");
  app = await buildApp({
    databasePath: join(tmpdir(), `op-russie-api-${Date.now()}.db`),
    staticDir,
    seedData: true,
  });
});

afterAll(async () => {
  await app.close();
});

function get(path: string): Promise<TestResponse> {
  return app.inject({ method: "GET", url: path }) as unknown as Promise<TestResponse>;
}

function post(path: string, payload?: object): Promise<TestResponse> {
  const options: Record<string, unknown> = { method: "POST", url: path };
  if (payload !== undefined) options.payload = payload;
  return app.inject(options) as unknown as Promise<TestResponse>;
}

describe("API", () => {
  it("no-cache sur le front", async () => {
    for (const path of ["/", "/app.js", "/style.css"]) {
      const response = await get(path);
      expect(response.headers["cache-control"]).toBe("no-cache");
      expect(response.statusCode).toBe(200);
    }
  });

  it("liste des incidents", async () => {
    const data = JSON.parse((await get("/api/incidents")).body);
    expect(data.count).toBeGreaterThanOrEqual(17);
    for (const incident of data.incidents) {
      expect("sources" in incident).toBe(true);
      expect(incident.sources.length).toBeGreaterThanOrEqual(1);
      expect(incident.score).toBeGreaterThan(0);
      expect(incident.absolute_score).toBeGreaterThan(0);
    }
  });

  it("geojson", async () => {
    const data = JSON.parse((await get("/api/incidents/geojson")).body);
    expect(data.type).toBe("FeatureCollection");
    const props = data.features[0].properties;
    expect("score" in props).toBe(true);
    expect("attribution" in props).toBe(true);
  });

  it("filtre par domaine", async () => {
    const data = JSON.parse((await get("/api/incidents?domain=MILITAIRE")).body);
    expect(data.count).toBeGreaterThanOrEqual(2);
    for (const incident of data.incidents) {
      expect(incident.domain).toBe("MILITAIRE");
    }
  });

  it("filtre par score minimal", async () => {
    const data = JSON.parse((await get("/api/incidents?min_score=3.5")).body);
    for (const incident of data.incidents) {
      expect(incident.score).toBeGreaterThanOrEqual(3.5);
    }
  });

  it("domaine inconnu rejeté", async () => {
    expect((await get("/api/incidents?domain=X")).statusCode).toBe(400);
  });

  it("recherche plein texte", async () => {
    const data = JSON.parse((await get("/api/incidents?q=Novitchok")).body);
    const ids = new Set(data.incidents.map((i: { id: string }) => i.id));
    expect(ids.has("salisbury-2018")).toBe(true);
    expect(ids.has("amesbury-2018")).toBe(true);
    const vide = JSON.parse(
      (await get("/api/incidents?q=xkcd%20ImpossibleMot")).body,
    );
    expect(vide.count).toBe(0);
  });

  it("filtre zone et cas létaux", async () => {
    const data = JSON.parse(
      (await get("/api/incidents?zone=nato_eu&has_deaths=true")).body,
    );
    expect(data.count).toBeGreaterThan(0);
    for (const incident of data.incidents) {
      expect(incident.zone).toBe("nato_eu");
      expect(incident.dead).toBeGreaterThan(0);
    }
    expect((await get("/api/incidents?zone=mars")).statusCode).toBe(400);
  });

  it("composantes exposées pour l'audit", async () => {
    const data = JSON.parse((await get("/api/incidents")).body);
    const khangoshvili = data.incidents.find(
      (i: { id: string }) => i.id === "khangoshvili-2019",
    );
    expect(khangoshvili.components).toEqual({
      W_zone: 3.0,
      W_humain: 4.0,
      W_escalade: 0.0,
      attribution_multiplier: 1.0,
    });
    const geo = JSON.parse((await get("/api/incidents/geojson")).body);
    const wZone = geo.features[0].properties.components.W_zone;
    expect([0.0, 2.0, 3.0]).toContain(wZone);
  });

  it("stats", async () => {
    const data = JSON.parse((await get("/api/stats")).body);
    expect(data.total).toBeGreaterThanOrEqual(17);
    expect(Number(data.by_year[0].year)).toBeGreaterThanOrEqual(2010);
  });

  it("documentation du scoring", async () => {
    const data = JSON.parse((await get("/api/scoring")).body);
    expect(data.max_score).toBe(10);
  });
});

describe("rescore et migration", () => {
  it("le rescore répare une base périmée", () => {
    const conn = connect(join(tmpdir(), `stale-${Date.now()}.db`));
    initSchema(conn);
    const bucha = SEED_INCIDENTS.find((i) => i.id === "bucha-2022")!;
    insertIncident(conn, bucha);
    conn
      .prepare(
        "UPDATE incidents SET score = 0, absolute_score = 0, raw_score = 0, raw_absolute_score = 0",
      )
      .run();
    rescore(conn);
    const row = conn
      .prepare("SELECT score, absolute_score FROM incidents WHERE id = 'bucha-2022'")
      .get() as { score: number; absolute_score: number };
    const attendu = Math.round(8.0 * 0.95 * 100) / 100;
    expect(row.score).toBe(attendu);
    expect(row.absolute_score).toBe(attendu);
    conn.close();
  });

  it("la migration ajoute les colonnes sur une ancienne base", () => {
    const conn = connect(join(tmpdir(), `old-${Date.now()}.db`));
    conn.exec(`
      CREATE TABLE incidents (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
          occurred_at TEXT NOT NULL, country TEXT NOT NULL, domain TEXT NOT NULL,
          method TEXT NOT NULL, zone TEXT NOT NULL, attribution TEXT NOT NULL,
          raw_score REAL NOT NULL, score REAL NOT NULL
      )
    `);
    initSchema(conn);
    const cols = new Set(
      (conn.pragma("table_info(incidents)") as { name: string }[]).map((c) => c.name),
    );
    for (const col of [
      "raw_absolute_score",
      "absolute_score",
      "actor",
      "treaties",
      "trajectory",
    ]) {
      expect(cols.has(col)).toBe(true);
    }
    conn.close();
  });
});

describe("données enrichies", () => {
  it("jeu de seed enrichi", () => {
    for (const incident of SEED_INCIDENTS) {
      expect(typeof incident.actor).toBe("string");
      expect((incident.actor as string).trim().length).toBeGreaterThan(0);
      expect(Array.isArray(incident.treaties)).toBe(true);
    }
    const avecTrajectoire = SEED_INCIDENTS.filter((i) => i.trajectory).length;
    expect(avecTrajectoire).toBeGreaterThanOrEqual(3);
  });

  it("champs exposés par l'API", async () => {
    const data = JSON.parse((await get("/api/incidents")).body);
    const mh17 = data.incidents.find((i: { id: string }) => i.id === "mh17-2014");
    expect(mh17.actor).toContain("brigade");
    expect(Array.isArray(mh17.treaties)).toBe(true);
    expect(mh17.treaties.length).toBeGreaterThanOrEqual(2);
    expect(Array.isArray(mh17.trajectory)).toBe(true);
    expect(mh17.trajectory[0].length).toBe(2);
    const nordStream = data.incidents.find(
      (i: { id: string }) => i.id === "nord-stream-2022",
    );
    expect(nordStream.trajectory).toBeNull();

    const geo = JSON.parse((await get("/api/incidents/geojson")).body);
    const props = geo.features.find(
      (f: { properties: { id: string } }) => f.properties.id === "mh17-2014",
    ).properties;
    expect(props.actor).toBe(mh17.actor);
    expect(props.trajectory).toEqual(mh17.trajectory);
  });
});

describe("erreurs de staging", () => {
  it("validate/reject sur un id inconnu", async () => {
    expect(
      (
        await post("/api/staging/999999/validate", {
          domain: "CYBER",
          method: "FIMI",
          zone: "nato_eu",
        })
      ).statusCode,
    ).toBe(404);
    expect((await post("/api/staging/999999/reject")).statusCode).toBe(404);
  });

  it("statut de staging inconnu", async () => {
    expect((await get("/api/staging?status=bizarre")).statusCode).toBe(400);
  });
});
