import { ensureDb } from "../db.js";
import { stageMany } from "./base.js";
import { DEFAULT_QUERY, collect as gdeltCollect } from "./gdelt.js";
import { collect as acledCollect } from "./acled.js";

interface Source {
  collect: (
    timespan: string,
    maxrecords: number,
    query: string | null,
  ) => Promise<import("./base.js").RawIncident[]>;
  defaultQuery?: string;
}

const SOURCES: Record<string, Source> = {
  gdelt: {
    collect: (t, m, q) => gdeltCollect(t, m, q ?? DEFAULT_QUERY),
    defaultQuery: DEFAULT_QUERY,
  },
  acled: { collect: (t, m) => acledCollect(t, m) },
};

export interface CliOptions {
  source: string;
  timespan: string;
  max: number;
  query: string | null;
}

export function parseArgs(argv: string[], sources: Record<string, Source> = SOURCES): CliOptions {
  const source = argv.find((_, i) => argv[i - 1] === "--source");
  const timespanFlagIdx = argv.indexOf("--timespan");
  const maxFlagIdx = argv.indexOf("--max");
  const queryFlagIdx = argv.indexOf("--query");
  if (!source || !sources[source]) {
    throw new Error(
      `--source requis (choix : ${Object.keys(sources).sort().join(", ")})`,
    );
  }
  return {
    source,
    timespan: timespanFlagIdx >= 0 ? (argv[timespanFlagIdx + 1] ?? "7d") : "7d",
    max: maxFlagIdx >= 0 ? Number(argv[maxFlagIdx + 1] ?? 50) : 50,
    query: queryFlagIdx >= 0 ? (argv[queryFlagIdx + 1] ?? null) : null,
  };
}

export interface RunOptions {
  databasePath?: string;
  sources?: Record<string, Source>;
}

export async function run(argv: string[], options: RunOptions = {}): Promise<string> {
  const sources = options.sources ?? SOURCES;
  const cliOptions = parseArgs(argv, sources);
  const connector = sources[cliOptions.source];
  let raws;
  try {
    raws = await connector.collect(cliOptions.timespan, cliOptions.max, cliOptions.query);
  } catch (error) {
    throw new Error(`Ingestion interrompue : ${(error as Error).message}`);
  }
  const conn = ensureDb(options.databasePath);
  const [inserted, skipped] = stageMany(conn, raws);
  const pending = (
    conn
      .prepare("SELECT COUNT(*) as n FROM staging_incidents WHERE status = 'pending'")
      .get() as { n: number }
  ).n;
  return (
    `[${cliOptions.source}] ${raws.length} candidats : ${inserted} nouveaux en attente, ` +
    `${skipped} doublons ignorés. File de validation : ${pending}.`
  );
}

if (process.argv[1]?.endsWith("cli.ts")) {
  run(process.argv.slice(2))
    .then((message) => console.log(message))
    .catch((error) => {
      console.error((error as Error).message);
      process.exit(1);
    });
}
