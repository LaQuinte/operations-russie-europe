import Database from "better-sqlite3";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface Incident {
  id: string;
  title: string;
  description: string;
  occurred_at: string;
  country: string;
  lat: number | null;
  lon: number | null;
  domain: string;
  method: string;
  zone: string;
  dead: number;
  wounded: number;
  critical_damage: boolean;
  escalations: string[];
  attribution: string;
  actor: string | null;
  treaties: string[];
  trajectory: [number, number][] | null;
  raw_score: number;
  score: number;
  raw_absolute_score: number;
  absolute_score: number;
  created_at?: string;
  updated_at?: string;
  components?: Record<string, number>;
  sources?: SourceRef[];
}

export interface SourceRef {
  url: string;
  publisher: string;
  title?: string | null;
}

export type Row = Record<string, unknown>;

const here = dirname(fileURLToPath(import.meta.url));
export const DB_PATH = resolve(here, "../../../data/app.db");
const SCHEMA_PATH = join(here, "schema.sql");

export function connect(dbPath: string = DB_PATH): Database.Database {
  mkdirSync(dirname(dbPath), { recursive: true });
  const conn = new Database(dbPath);
  conn.pragma("foreign_keys = ON");
  return conn;
}

export function initSchema(conn: Database.Database): void {
  conn.exec(readFileSync(SCHEMA_PATH, "utf-8"));
  migrate(conn);
}

function migrate(conn: Database.Database): void {
  const cols = new Set(
    (conn.pragma("table_info(incidents)") as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  for (const col of ["raw_absolute_score", "absolute_score"] as const) {
    if (!cols.has(col)) {
      conn.exec(
        `ALTER TABLE incidents ADD COLUMN ${col} REAL NOT NULL DEFAULT 0`,
      );
    }
  }
  if (!cols.has("actor")) {
    conn.exec("ALTER TABLE incidents ADD COLUMN actor TEXT");
  }
  if (!cols.has("treaties")) {
    conn.exec(
      "ALTER TABLE incidents ADD COLUMN treaties TEXT NOT NULL DEFAULT '[]'",
    );
  }
  if (!cols.has("trajectory")) {
    conn.exec("ALTER TABLE incidents ADD COLUMN trajectory TEXT");
  }
  conn.exec(
    "CREATE INDEX IF NOT EXISTS idx_incidents_abs_score ON incidents(absolute_score)",
  );
}

export function ensureDb(dbPath: string = DB_PATH): Database.Database {
  const conn = connect(dbPath);
  initSchema(conn);
  return conn;
}

export function rowToIncident(row: Row): Incident {
  const incident = { ...row } as Record<string, unknown>;
  incident.escalations = JSON.parse((incident.escalations as string) || "[]");
  incident.treaties = JSON.parse((incident.treaties as string) || "[]");
  incident.trajectory = incident.trajectory
    ? JSON.parse(incident.trajectory as string)
    : null;
  incident.critical_damage = Boolean(incident.critical_damage);
  return incident as unknown as Incident;
}
