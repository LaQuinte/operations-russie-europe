import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, initSchema } from "../src/db.js";
import { buildApp } from "../src/server.js";
import { RawIncident, stage } from "../src/ingest/base.js";
import {
  DEFAULT_QUERY,
  GdeltError,
  collect as gdeltCollect,
  fetchArticles,
  parseSeenDate,
  retryAfterSeconds,
  toRaw as gdeltToRaw,
} from "../src/ingest/gdelt.js";
import {
  AcledError,
  collect as acledCollect,
  credentials,
  fetchEvents,
  guessZone,
  isRussianOperation,
  toRaw as acledToRaw,
} from "../src/ingest/acled.js";
import { run as runCli } from "../src/ingest/cli.js";
import type { FastifyInstance } from "fastify";

const ARTICLE = {
  url: "https://example.org/sabotage-baltique",
  title: "New damage to undersea cable in the Baltic Sea suspected",
  seendate: "20261128T143000Z",
  domain: "example.org",
  language: "eng",
  sourcecountry: "FR",
};

describe("mapping GDELT", () => {
  it("article vers candidat brut", () => {
    const raw = gdeltToRaw(ARTICLE);
    expect(raw.connector).toBe("gdelt");
    expect(raw.published_at).toBe("2026-11-28");
    expect(raw.publisher).toBe("example.org");
    expect(raw.dedup_hash.length).toBe(64);
  });

  it("parse_seen_date", () => {
    expect(parseSeenDate(null)).toBeNull();
    expect(parseSeenDate("")).toBeNull();
    expect(parseSeenDate("garbage")).toBeNull();
    expect(parseSeenDate("20260115T093000Z")).toBe("2026-01-15");
  });

  it("to_raw sans date", () => {
    const raw = gdeltToRaw({ url: "https://example.org/a", title: "T" });
    expect(raw.published_at).toBeNull();
    expect(raw.title).toBe("T");
  });
});

describe("staging et déduplication", () => {
  it("dédup par hash", () => {
    const conn = connect(join(tmpdir(), `staging-${Date.now()}.db`));
    initSchema(conn);
    const raw = gdeltToRaw(ARTICLE);
    expect(stage(conn, raw)).toBe(true);
    expect(stage(conn, raw)).toBe(false);
    const count = (
      conn.prepare("SELECT COUNT(*) as n FROM staging_incidents").get() as { n: number }
    ).n;
    expect(count).toBe(1);
    conn.close();
  });
});

describe("promoting des candidats via l'API", () => {
  let app: FastifyInstance;
  let dbPath: string;
  let counter = 0;

  beforeAll(async () => {
    dbPath = join(tmpdir(), `op-russie-ingest-${Date.now()}.db`);
    app = await buildApp({ databasePath: dbPath, seedData: true });
  });

  afterAll(async () => {
    await app.close();
  });

  function stageCandidate(): number {
    counter += 1;
    const article = { ...ARTICLE, url: `${ARTICLE.url}?v${counter}` };
    const conn = connect(dbPath);
    initSchema(conn);
    const raw = gdeltToRaw(article);
    stage(conn, raw);
    const row = conn
      .prepare("SELECT id FROM staging_incidents WHERE dedup_hash = ?")
      .get(raw.dedup_hash) as { id: number };
    conn.close();
    return row.id;
  }

  it("validate promeut en incident", async () => {
    const stagingId = stageCandidate();
    const res = await app.inject({
      method: "POST",
      url: `/api/staging/${stagingId}/validate`,
      payload: {
        domain: "MARITIME_INFRA",
        method: "COUPURE_CABLE",
        zone: "nato_eu",
        critical_damage: true,
        country: "Suède",
        lat: 55.9,
        lon: 19.5,
      },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.status).toBe("validated");
    expect(body.score).toBeGreaterThan(0);

    const data = JSON.parse((await app.inject({ method: "GET", url: "/api/incidents" })).body);
    const promoted = data.incidents.find((i: { id: string }) => i.id === body.incident_id);
    expect(promoted.domain).toBe("MARITIME_INFRA");
    expect(promoted.sources[0].url.startsWith(ARTICLE.url)).toBe(true);
  });

  it("validate sans domaine valide rejeté", async () => {
    const stagingId = stageCandidate();
    const res = await app.inject({
      method: "POST",
      url: `/api/staging/${stagingId}/validate`,
      payload: { domain: "INEXISTANT", method: "FIMI", zone: "nato_eu" },
    });
    expect(res.statusCode).toBe(400);
  });

  it("validate deux fois : conflit", async () => {
    const stagingId = stageCandidate();
    const payload = { domain: "INFORMATION", method: "FIMI", zone: "nato_eu" };
    const first = await app.inject({
      method: "POST",
      url: `/api/staging/${stagingId}/validate`,
      payload,
    });
    expect(first.statusCode).toBe(200);
    const second = await app.inject({
      method: "POST",
      url: `/api/staging/${stagingId}/validate`,
      payload,
    });
    expect(second.statusCode).toBe(409);
  });

  it("reject", async () => {
    const stagingId = stageCandidate();
    const res = await app.inject({
      method: "POST",
      url: `/api/staging/${stagingId}/reject`,
    });
    expect(res.statusCode).toBe(200);
    const data = JSON.parse(
      (await app.inject({ method: "GET", url: "/api/staging?status=rejected" })).body,
    );
    const row = data.candidates.find((c: { id: number }) => c.id === stagingId);
    expect(row.status).toBe("rejected");
  });

  it("validate sans date requiert occurred_at", async () => {
    const conn = connect(dbPath);
    const raw = gdeltToRaw({ url: `https://example.org/sans-date-${Date.now()}`, title: "Sans date" });
    stage(conn, raw);
    const row = conn
      .prepare("SELECT id FROM staging_incidents WHERE dedup_hash = ?")
      .get(raw.dedup_hash) as { id: number };
    conn.close();
    const res = await app.inject({
      method: "POST",
      url: `/api/staging/${row.id}/validate`,
      payload: { domain: "INFORMATION", method: "FIMI", zone: "nato_eu" },
    });
    expect(res.statusCode).toBe(422);
  });

  it("validate avec escalade inconnue", async () => {
    const conn = connect(dbPath);
    const raw = gdeltToRaw({
      url: `https://example.org/esc-${Date.now()}`,
      title: "Esc",
      seendate: "20261201T000000Z",
    });
    stage(conn, raw);
    const row = conn
      .prepare("SELECT id FROM staging_incidents WHERE dedup_hash = ?")
      .get(raw.dedup_hash) as { id: number };
    conn.close();
    const res = await app.inject({
      method: "POST",
      url: `/api/staging/${row.id}/validate`,
      payload: {
        domain: "CYBER",
        method: "FIMI",
        zone: "nato_eu",
        escalations: ["mauvais_flag"],
      },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("GDELT : requêtes HTTP", () => {
  const noSleep = async () => {};
  const fixture = JSON.stringify({
    articles: [
      {
        url: "https://example.org/x",
        title: "X",
        seendate: "20261210T000000Z",
        domain: "example.org",
      },
    ],
  });

  function okResponse(body: string): Response {
    return new Response(body, { status: 200 });
  }

  it("fetch sans réseau réel", async () => {
    const captured: string[] = [];
    const fakeFetch = async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
      captured.push(String(input));
      return okResponse(fixture);
    };
    const raws = await gdeltCollect("3d", 10, DEFAULT_QUERY, fakeFetch as typeof fetch, noSleep);
    expect(raws.length).toBe(1);
    expect(raws[0].published_at).toBe("2026-12-10");
    expect(captured[0]).toContain("timespan=3d");
  });

  it("réessai après un 429", async () => {
    let calls = 0;
    const fakeFetch = async (): Promise<Response> => {
      calls += 1;
      if (calls < 3) {
        return new Response("", { status: 429 });
      }
      return okResponse(fixture);
    };
    const articles = await fetchArticles("7d", 50, DEFAULT_QUERY, fakeFetch as typeof fetch, noSleep);
    expect(articles.length).toBe(1);
    expect(calls).toBe(3);
  });

  it("échec définitif après 429 répétés", async () => {
    const fakeFetch = async (): Promise<Response> => new Response("", { status: 429 });
    await expect(
      fetchArticles("7d", 50, DEFAULT_QUERY, fakeFetch as typeof fetch, noSleep),
    ).rejects.toThrow(/429/);
  });

  it("autre erreur HTTP : pas de réessai", async () => {
    let calls = 0;
    const fakeFetch = async (): Promise<Response> => {
      calls += 1;
      return new Response("", { status: 403 });
    };
    await expect(
      fetchArticles("7d", 50, DEFAULT_QUERY, fakeFetch as typeof fetch, noSleep),
    ).rejects.toThrow(/403/);
    expect(calls).toBe(1);
  });

  it("corps vide puis succès", async () => {
    let calls = 0;
    const fakeFetch = async (): Promise<Response> => {
      calls += 1;
      return okResponse(calls === 1 ? "" : fixture);
    };
    const articles = await fetchArticles("7d", 50, DEFAULT_QUERY, fakeFetch as typeof fetch, noSleep);
    expect(articles.length).toBe(1);
    expect(calls).toBe(2);
  });

  it("corps HTML : échec définitif", async () => {
    const fakeFetch = async (): Promise<Response> =>
      okResponse("<html>Please try again later</html>");
    await expect(
      fetchArticles("7d", 50, DEFAULT_QUERY, fakeFetch as typeof fetch, noSleep),
    ).rejects.toThrow(/non JSON.*Please try again later/s);
  });
});

describe("Retry-After", () => {
  it("en secondes", () => {
    expect(retryAfterSeconds("7")).toBe(7);
  });

  it("en date HTTP", () => {
    const dans30s = new Date(Date.now() + 30_000).toUTCString();
    const wait = retryAfterSeconds(dans30s);
    expect(wait).not.toBeNull();
    expect(wait!).toBeGreaterThanOrEqual(20);
    expect(wait!).toBeLessThanOrEqual(30);
  });

  it("absent ou invalide", () => {
    expect(retryAfterSeconds(null)).toBeNull();
    expect(retryAfterSeconds("9999")).toBe(120);
    expect(retryAfterSeconds("pas-une-date")).toBeNull();
  });
});

describe("CLI d'ingestion", () => {
  it("stage les candidats et compte les doublons", async () => {
    const dbPath = join(tmpdir(), `cli-${Date.now()}.db`);
    const fakeSources = {
      gdelt: {
        collect: async () => [
          gdeltToRaw({
            url: "https://example.org/cli-test",
            title: "CLI test",
            seendate: "20261209T000000Z",
            domain: "example.org",
          }),
        ],
      },
    };
    const message = await runCli(
      ["--source", "gdelt", "--timespan", "7d", "--max", "50"],
      { databasePath: dbPath, sources: fakeSources },
    );
    expect(message).toContain("1 nouveaux en attente");
  });

  it("source inconnue rejetée", async () => {
    await expect(runCli(["--source", "inconnu"])).rejects.toThrow(/source/);
  });
});

describe("ACLED", () => {
  const EVENT = {
    event_id_cnty: "POL12345",
    event_date: "2026-12-08",
    event_type: "Air/drone strike",
    sub_event_type: "Drone strike",
    actor1: "Russia: Armed Forces (2014-)",
    actor2: "Military of Poland (2015-)",
    country: "Poland",
    location: "Bialystok",
    latitude: "53.13",
    longitude: "23.16",
    fatalities: "2",
    notes: "Russian drones struck an infrastructure site.",
    source: "Reuters",
  };

  it("mapping et zone proposée", () => {
    const raw = acledToRaw(EVENT);
    expect(raw.connector).toBe("acled");
    expect(raw.external_id).toBe("POL12345");
    expect(raw.published_at).toBe("2026-12-08");
    expect(raw.payload.proposed_zone).toBe("nato_eu");
    expect(raw.payload.original_source).toBe("Reuters");
  });

  it("filtre acteur russe", () => {
    expect(isRussianOperation(EVENT)).toBe(true);
    const autre = { ...EVENT, actor1: "Military of Ukraine (2014-)", actor2: "" };
    expect(isRussianOperation(autre)).toBe(false);
  });

  it("guess_zone", () => {
    expect(guessZone("Estonia")).toBe("nato_eu");
    expect(guessZone("Moldova")).toBe("third_country");
    expect(guessZone("Ukraine")).toBe("conflict");
    expect(guessZone("Brésil")).toBeNull();
    expect(guessZone(null)).toBeNull();
  });

  it("identifiants manquants", () => {
    expect(() => credentials({})).toThrow(/Identifiants ACLED manquants/);
  });

  it("fetch avec clé", async () => {
    const fixture = JSON.stringify({ status: "success", data: [EVENT] });
    const captured: { url: string; headers: Record<string, string> }[] = [];
    const fakeFetch = async (input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> => {
      captured.push({
        url: String(input),
        headers: (init?.headers as Record<string, string>) ?? {},
      });
      return new Response(fixture, { status: 200 });
    };
    const events = await fetchEvents(15, 500, fakeFetch as typeof fetch, {
      ACLED_EMAIL: "user@example.org",
      ACLED_KEY: "secret-key",
    });
    expect(events[0].event_id_cnty).toBe("POL12345");
    expect(captured[0].url).toContain("key=secret-key");
    expect(captured[0].url).toContain("email=user%40example.org");
    expect("Authorization" in captured[0].headers).toBe(false);
  });

  it("collect filtre les non-russes", async () => {
    const nonRusse = {
      ...EVENT,
      event_id_cnty: "UKR999",
      actor1: "Military of Ukraine (2014-)",
    };
    const fakeSources = { fetch: async () => [EVENT, nonRusse] };
    void fakeSources;
    const env = { ACLED_EMAIL: "user@example.org", ACLED_KEY: "secret-key" };
    const raws = await acledCollect(
      "7d",
      500,
      null,
      async () => new Response(JSON.stringify({ data: [EVENT, nonRusse] }), { status: 200 }),
      env,
    );
    expect(raws.length).toBe(1);
    expect(raws[0].external_id).toBe("POL12345");
  });

  it("réponse inattendue", async () => {
    const env = { ACLED_EMAIL: "user@example.org", ACLED_KEY: "secret-key" };
    await expect(
      fetchEvents(30, 500, async () => new Response('{"error":"boom"}', { status: 200 }), env),
    ).rejects.toThrow(AcledError);
  });
});
