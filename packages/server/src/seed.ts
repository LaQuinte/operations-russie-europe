import type { Database } from "better-sqlite3";
import { computeScore } from "./scoring.js";
import type { Row, SourceRef } from "./db.js";

export interface SeedIncident {
  id: string;
  title: string;
  description: string;
  occurred_at: string;
  country: string;
  lat?: number | null;
  lon?: number | null;
  domain: string;
  method: string;
  zone: string;
  dead?: number;
  wounded?: number;
  critical_damage?: boolean;
  escalations?: string[];
  attribution: string;
  actor?: string | null;
  treaties?: string[];
  trajectory?: [number, number][] | null;
  sources?: { url: string; publisher: string; title?: string }[];
}

export function upsertSource(conn: Database, source: SourceRef): number {
  conn
    .prepare(
      `
      INSERT INTO sources (url, publisher, title) VALUES (?, ?, ?)
      ON CONFLICT(url) DO UPDATE SET publisher = excluded.publisher,
                                     title = excluded.title
      `,
    )
    .run(source.url, source.publisher, source.title ?? null);
  const row = conn.prepare("SELECT id FROM sources WHERE url = ?").get(source.url) as {
    id: number;
  };
  return row.id;
}

export function insertIncident(conn: Database, incident: SeedIncident): void {
  const result = computeScore(
    incident.zone,
    incident.dead ?? 0,
    incident.wounded ?? 0,
    incident.critical_damage ?? false,
    incident.escalations ?? [],
    incident.attribution,
  );
  conn
    .prepare(
      `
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
      `,
    )
    .run(
      incident.id,
      incident.title,
      incident.description,
      incident.occurred_at,
      incident.country,
      incident.lat ?? null,
      incident.lon ?? null,
      incident.domain,
      incident.method,
      incident.zone,
      incident.dead ?? 0,
      incident.wounded ?? 0,
      incident.critical_damage ? 1 : 0,
      JSON.stringify(incident.escalations ?? []),
      incident.attribution,
      incident.actor ?? null,
      JSON.stringify(incident.treaties ?? []),
      incident.trajectory ? JSON.stringify(incident.trajectory) : null,
      result.raw_score,
      result.score,
      result.raw_absolute_score,
      result.absolute_score,
    );
  for (const source of incident.sources ?? []) {
    const sourceId = upsertSource(conn, source);
    conn
      .prepare(
        "INSERT OR IGNORE INTO incident_sources (incident_id, source_id) VALUES (?, ?)",
      )
      .run(incident.id, sourceId);
  }
}

export function rescore(conn: Database): void {
  const rows = conn
    .prepare(
      "SELECT id, zone, dead, wounded, critical_damage, escalations, attribution FROM incidents",
    )
    .all() as Row[];
  const update = conn.prepare(
    `UPDATE incidents SET raw_score = ?, score = ?,
       raw_absolute_score = ?, absolute_score = ?, updated_at = datetime('now')
       WHERE id = ?`,
  );
  for (const row of rows) {
    const result = computeScore(
      row.zone as string,
      row.dead as number,
      row.wounded as number,
      Boolean(row.critical_damage),
      JSON.parse((row.escalations as string) || "[]"),
      row.attribution as string,
    );
    update.run(
      result.raw_score,
      result.score,
      result.raw_absolute_score,
      result.absolute_score,
      row.id,
    );
  }
}
