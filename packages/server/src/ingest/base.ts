import { createHash } from "node:crypto";
import type { Database } from "better-sqlite3";

export class RawIncident {
  connector: string;
  external_id: string;
  title: string;
  url: string;
  publisher: string | null;
  published_at: string | null;
  description: string;
  country: string | null;
  payload: Record<string, unknown>;

  constructor(init: {
    connector: string;
    external_id: string;
    title: string;
    url: string;
    publisher?: string | null;
    published_at?: string | null;
    description?: string;
    country?: string | null;
    payload?: Record<string, unknown>;
  }) {
    this.connector = init.connector;
    this.external_id = init.external_id;
    this.title = init.title;
    this.url = init.url;
    this.publisher = init.publisher ?? null;
    this.published_at = init.published_at ?? null;
    this.description = init.description ?? "";
    this.country = init.country ?? null;
    this.payload = init.payload ?? {};
  }

  get dedup_hash(): string {
    return createHash("sha256")
      .update(`${this.connector}:${this.external_id}`, "utf-8")
      .digest("hex");
  }
}

export function stage(conn: Database, raw: RawIncident): boolean {
  const result = conn
    .prepare(
      `
      INSERT OR IGNORE INTO staging_incidents
          (dedup_hash, connector, external_id, title, description, occurred_at,
           country, source_url, source_publisher, payload)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      raw.dedup_hash,
      raw.connector,
      raw.external_id,
      raw.title,
      raw.description,
      raw.published_at,
      raw.country,
      raw.url,
      raw.publisher,
      JSON.stringify(raw.payload),
    );
  return result.changes > 0;
}

export function stageMany(
  conn: Database,
  raws: RawIncident[],
): [number, number] {
  let inserted = 0;
  for (const raw of raws) {
    if (stage(conn, raw)) inserted += 1;
  }
  return [inserted, raws.length - inserted];
}
