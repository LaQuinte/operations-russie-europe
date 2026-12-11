import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ATTRIBUTION_LEVELS,
  DOMAINS,
  ESCALATION_FLAGS,
  MAX_SCORE,
  METHODS,
  ZONES,
} from "./taxonomy.js";
import * as scoring from "./scoring.js";
import { ensureDb, rowToIncident, type Incident, type Row } from "./db.js";
import { insertIncident, rescore } from "./seed.js";
import { SEED_INCIDENTS } from "./seedData.js";

export interface QueryFilters {
  domain?: string;
  country?: string;
  attribution?: string;
  min_score?: number;
  since?: string;
  until?: string;
  q?: string;
  zone?: string;
  has_deaths?: boolean;
}

export interface BuildOptions {
  databasePath?: string;
  staticDir?: string;
  seedData?: boolean;
}

interface StagingRow extends Row {
  id: number;
  dedup_hash: string;
  connector: string;
  external_id: string;
  title: string;
  description: string;
  occurred_at: string | null;
  country: string | null;
  source_url: string;
  source_publisher: string | null;
  payload: string;
  status: string;
  incident_id: string | null;
  ingested_at: string;
  decided_at: string | null;
}

export async function buildApp(options: BuildOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });

  const seedData = options.seedData !== false;
  const conn = ensureDb(options.databasePath);
  if (seedData) {
    for (const incident of SEED_INCIDENTS) {
      insertIncident(conn, incident);
    }
    rescore(conn);
  }
  app.decorate("db", conn);

  const staticDir =
    options.staticDir ??
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../../packages/web/dist",
    );
  if (existsSync(staticDir)) {
    await app.register(fastifyStatic, {
      root: staticDir,
      prefix: "/",
    });
    app.addHook("onSend", (request, reply, payload, done) => {
      if (!request.url.startsWith("/api")) {
        reply.header("Cache-Control", "no-cache");
      }
      done();
    });
  }

  function withComponents(incident: Incident): Incident {
    incident.components = {
      W_zone: scoring.wZone(incident.zone),
      W_humain: scoring.wHumain(incident.dead, incident.wounded, incident.critical_damage),
      W_escalade: scoring.wEscalade(incident.escalations),
      attribution_multiplier: scoring.attributionMultiplier(incident.attribution),
    };
    return incident;
  }

  function parseFilters(request: FastifyRequest): QueryFilters {
    const q = request.query as Record<string, string | undefined>;
    const filters: QueryFilters = {};
    const domain = q.domain?.trim();
    const attribution = q.attribution?.trim();
    const zone = q.zone?.trim();
    if (domain) {
      if (!(domain in DOMAINS)) {
        throw new HttpError(400, `Domaine inconnu : ${domain}`);
      }
      filters.domain = domain;
    }
    if (attribution) {
      if (!(attribution in ATTRIBUTION_LEVELS)) {
        throw new HttpError(400, `Attribution inconnue : ${attribution}`);
      }
      filters.attribution = attribution;
    }
    if (zone) {
      if (!(zone in ZONES)) {
        throw new HttpError(400, `Zone inconnue : ${zone}`);
      }
      filters.zone = zone;
    }
    if (q.min_score !== undefined && q.min_score !== "") {
      const value = Number(q.min_score);
      if (Number.isNaN(value) || value < 0 || value > 10) {
        throw new HttpError(422, "min_score doit être un nombre entre 0 et 10");
      }
      filters.min_score = value;
    }
    if (q.since) filters.since = q.since;
    if (q.until) filters.until = q.until;
    if (q.q) filters.q = q.q;
    if (q.has_deaths === "true" || q.has_deaths === "1") filters.has_deaths = true;
    return filters;
  }

  class HttpError extends Error {
    constructor(
      public statusCode: number,
      message: string,
    ) {
      super(message);
    }
  }

  function queryIncidents(filters: QueryFilters): Incident[] {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filters.domain) {
      clauses.push("domain = ?");
      params.push(filters.domain);
    }
    if (filters.country) {
      clauses.push("country LIKE ?");
      params.push(`%${filters.country}%`);
    }
    if (filters.attribution) {
      clauses.push("attribution = ?");
      params.push(filters.attribution);
    }
    if (filters.min_score !== undefined) {
      clauses.push("score >= ?");
      params.push(filters.min_score);
    }
    if (filters.since) {
      clauses.push("occurred_at >= ?");
      params.push(filters.since);
    }
    if (filters.until) {
      clauses.push("occurred_at <= ?");
      params.push(filters.until);
    }
    if (filters.zone) {
      clauses.push("zone = ?");
      params.push(filters.zone);
    }
    if (filters.has_deaths) {
      clauses.push("dead > 0");
    }
    if (filters.q) {
      for (const token of filters.q.split(" ").filter((t) => t)) {
        const like = `%${token}%`;
        clauses.push(
          "(title LIKE ? OR description LIKE ? OR country LIKE ? OR method LIKE ?)",
        );
        params.push(like, like, like, like);
      }
    }
    let sql = "SELECT * FROM incidents";
    if (clauses.length) sql += " WHERE " + clauses.join(" AND ");
    sql += " ORDER BY occurred_at DESC";
    return (app.db.prepare(sql).all(...params) as Row[]).map((row) =>
      withComponents(rowToIncident(row)),
    );
  }

  app.get("/api/incidents", async (request) => {
    const filters = parseFilters(request);
    const incidents = queryIncidents(filters);
    const sourceRows = app.db
      .prepare(
        `SELECT s.*, isx.incident_id FROM sources s
         JOIN incident_sources isx ON isx.source_id = s.id`,
      )
      .all() as (Row & { incident_id: string })[];
    const sourcesByIncident = new Map<string, { url: string; publisher: string; title: string | null }[]>();
    for (const row of sourceRows) {
      const list = sourcesByIncident.get(row.incident_id) ?? [];
      list.push({
        url: row.url as string,
        publisher: row.publisher as string,
        title: (row.title as string | null) ?? null,
      });
      sourcesByIncident.set(row.incident_id, list);
    }
    for (const incident of incidents) {
      incident.sources = sourcesByIncident.get(incident.id) ?? [];
    }
    return { count: incidents.length, incidents };
  });

  app.get("/api/incidents/geojson", async (request) => {
    const filters = parseFilters(request);
    const incidents = queryIncidents(filters);
    const features = incidents
      .filter((i) => i.lat !== null && i.lon !== null)
      .map((i) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [i.lon, i.lat] },
        properties: {
          id: i.id,
          title: i.title,
          description: i.description,
          date: i.occurred_at,
          country: i.country,
          domain: i.domain,
          method: i.method,
          zone: i.zone,
          dead: i.dead,
          wounded: i.wounded,
          critical_damage: i.critical_damage,
          escalations: i.escalations,
          attribution: i.attribution,
          actor: i.actor,
          treaties: i.treaties,
          trajectory: i.trajectory,
          score: i.score,
          absolute_score: i.absolute_score,
          components: i.components,
        },
      }));
    return { type: "FeatureCollection", features };
  });

  app.get("/api/stats", async () => {
    const byDomain = app.db
      .prepare(
        `SELECT domain, COUNT(*) as n, AVG(score) as avg_score,
                SUM(dead) as dead FROM incidents GROUP BY domain`,
      )
      .all();
    const byYear = app.db
      .prepare(
        `SELECT substr(occurred_at, 1, 4) as year, COUNT(*) as n
         FROM incidents GROUP BY year ORDER BY year`,
      )
      .all();
    const total = (app.db.prepare("SELECT COUNT(*) as n FROM incidents").get() as { n: number }).n;
    return { total, by_domain: byDomain, by_year: byYear };
  });

  app.get("/api/scoring", async () => {
    return {
      formula: "Score = min(10, 2 + W_zone + W_humain + W_escalade) × multiplicateur",
      formula_absolute:
        "Gravité absolue = min(10, 2 + W_humain + W_escalade) × multiplicateur (sans W_zone)",
      zones: Object.fromEntries(
        Object.entries(ZONES).map(([k, v]) => [k, v.weight]),
      ),
      human: { aucun: 0, blesses_ou_critique: 2, deces: 4, plus_de_10_deces: 6 },
      escalation_flags: ESCALATION_FLAGS,
      attribution_multipliers: Object.fromEntries(
        Object.entries(ATTRIBUTION_LEVELS).map(([k, v]) => [k, v.multiplier]),
      ),
      max_score: MAX_SCORE,
    };
  });

  app.get("/api/staging", async (request) => {
    const status = (request.query as Record<string, string>).status ?? "pending";
    if (!["pending", "validated", "rejected"].includes(status)) {
      throw new HttpError(400, `Statut inconnu : ${status}`);
    }
    const rows = app.db
      .prepare(
        "SELECT * FROM staging_incidents WHERE status = ? ORDER BY ingested_at DESC",
      )
      .all(status) as StagingRow[];
    return {
      count: rows.length,
      candidates: rows.map((r) => ({
        ...r,
        payload: JSON.parse(r.payload || "{}"),
      })),
    };
  });

  interface ValidateBody {
    domain: string;
    method: string;
    zone: string;
    attribution?: string;
    title?: string;
    description?: string;
    occurred_at?: string;
    country?: string;
    lat?: number;
    lon?: number;
    dead?: number;
    wounded?: number;
    critical_damage?: boolean;
    escalations?: string[];
  }

  app.post<{ Params: { staging_id: number }; Body: ValidateBody }>(
    "/api/staging/:staging_id/validate",
    async (request) => {
      const stagingId = Number(request.params.staging_id);
      const body = request.body;
      const row = getStaging(stagingId);
      if (!(body.domain in DOMAINS)) {
        throw new HttpError(400, `Domaine inconnu : ${body.domain}`);
      }
      if (!(body.domain in METHODS) || !METHODS[body.domain].includes(body.method)) {
        throw new HttpError(
          400,
          `Méthode inconnue pour ${body.domain} : ${body.method}`,
        );
      }
      if (!(body.zone in ZONES)) {
        throw new HttpError(400, `Zone inconnue : ${body.zone}`);
      }
      const attribution = body.attribution ?? "dispute";
      if (!(attribution in ATTRIBUTION_LEVELS)) {
        throw new HttpError(400, `Attribution inconnue : ${attribution}`);
      }
      const escalations = body.escalations ?? [];
      const unknownEscalations = escalations.filter(
        (e) => !(e in ESCALATION_FLAGS),
      );
      if (unknownEscalations.length > 0) {
        throw new HttpError(
          400,
          `Flags d'escalade inconnus : [${unknownEscalations.sort().join(", ")}]`,
        );
      }
      if (row.status !== "pending") {
        throw new HttpError(409, `Candidat déjà traité (${row.status})`);
      }

      const payload = JSON.parse(row.payload || "{}");
      const occurredAt = body.occurred_at ?? row.occurred_at;
      if (!occurredAt) {
        throw new HttpError(422, "occurred_at requis (absent de la source brute)");
      }
      const incident = {
        id: `stg-${row.dedup_hash.slice(0, 12)}`,
        title: body.title ?? row.title,
        description:
          body.description ?? row.description ?? payload.title ?? "",
        occurred_at: occurredAt,
        country: body.country ?? row.country ?? "",
        lat: body.lat ?? null,
        lon: body.lon ?? null,
        domain: body.domain,
        method: body.method,
        zone: body.zone,
        dead: body.dead ?? 0,
        wounded: body.wounded ?? 0,
        critical_damage: body.critical_damage ?? false,
        escalations,
        attribution,
        sources: [
          {
            publisher: row.source_publisher ?? row.connector,
            title: row.title,
            url: row.source_url,
          },
        ],
      };
      insertIncident(app.db, incident);
      const scores = app.db
        .prepare("SELECT score, absolute_score FROM incidents WHERE id = ?")
        .get(incident.id) as { score: number; absolute_score: number };
      app.db
        .prepare(
          `UPDATE staging_incidents SET status = 'validated', incident_id = ?,
           decided_at = datetime('now') WHERE id = ?`,
        )
        .run(incident.id, stagingId);
      return {
        status: "validated",
        incident_id: incident.id,
        score: scores.score,
        absolute_score: scores.absolute_score,
      };
    },
  );

  app.post<{ Params: { staging_id: number } }>(
    "/api/staging/:staging_id/reject",
    async (request) => {
      const stagingId = Number(request.params.staging_id);
      getStaging(stagingId);
      app.db
        .prepare(
          `UPDATE staging_incidents SET status = 'rejected',
           decided_at = datetime('now') WHERE id = ?`,
        )
        .run(stagingId);
      return { status: "rejected" };
    },
  );

  function getStaging(stagingId: number): StagingRow {
    const row = app.db
      .prepare("SELECT * FROM staging_incidents WHERE id = ?")
      .get(stagingId) as StagingRow | undefined;
    if (!row) {
      throw new HttpError(404, `Candidat de staging inconnu : ${stagingId}`);
    }
    return row;
  }

  app.setErrorHandler((error, _request, reply: FastifyReply) => {
    const err = error as Error & { statusCode?: number; validation?: unknown };
    if (error instanceof HttpError) {
      void reply.code(err.statusCode!).send({ detail: err.message });
      return;
    }
    if (err.statusCode === 400 || err.validation) {
      void reply.code(400).send({ detail: err.message });
      return;
    }
    if (err.statusCode === 422) {
      void reply.code(422).send({ detail: err.message });
      return;
    }
    void reply.code(500).send({ detail: err.message });
  });

  return app;
}

declare module "fastify" {
  interface FastifyInstance {
    db: import("better-sqlite3").Database;
  }
}
