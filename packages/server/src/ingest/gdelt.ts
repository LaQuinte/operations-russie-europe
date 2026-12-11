import { RawIncident } from "./base.js";

export const MAX_WAIT_S = 120;

export const API_URL = "https://api.gdeltproject.org/api/v2/doc/doc";

export const DEFAULT_QUERY =
  '(russia OR kremlin OR "russian forces") ' +
  '(sabotage OR arson OR poisoning OR jamming OR "airspace violation" ' +
  'OR cyberattack OR "undersea cable" OR "drone incursion") ' +
  "(europe OR baltic OR NATO OR poland OR estonia OR latvia OR lithuania " +
  "OR finland OR germany OR france OR sweden OR denmark OR moldova) sourcelang:eng";

const USER_AGENT = "russie-operations-europe/0.1 (open data ingest)";

export class GdeltError extends Error {}

export interface GdeltArticle {
  url: string;
  title?: string;
  seendate?: string;
  domain?: string;
  [key: string]: unknown;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function retryAfterSeconds(retryAfter: string | null): number | null {
  if (!retryAfter) return null;
  const value = retryAfter.trim();
  if (/^\d+$/.test(value)) {
    return Math.min(Number(value), MAX_WAIT_S);
  }
  const target = Date.parse(value);
  if (Number.isNaN(target)) return null;
  const delta = Math.round((target - Date.now()) / 1000);
  return Math.max(0, Math.min(delta, MAX_WAIT_S));
}

export async function fetchArticles(
  timespan = "7d",
  maxrecords = 50,
  query: string = DEFAULT_QUERY,
  fetchImpl: typeof fetch = fetch,
  sleepFn: (ms: number) => Promise<void> = sleep,
): Promise<GdeltArticle[]> {
  const params = new URLSearchParams({
    query,
    mode: "artlist",
    format: "json",
    timespan,
    maxrecords: String(Math.min(maxrecords, 250)),
    sort: "datedesc",
  });
  const url = `${API_URL}?${params}`;
  const attempts = 3;
  for (let attempt = 0; attempt < attempts; attempt++) {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      if (attempt < attempts - 1) {
        await sleepFn(10 * (attempt + 1) * 1000);
        continue;
      }
      throw new GdeltError(
        `GDELT est injoignable (${(error as Error).message}). Réessayez dans quelques minutes.`,
      );
    }
    if (response.status === 429 && attempt < attempts - 1) {
      const wait =
        retryAfterSeconds(response.headers.get("retry-after")) ??
        10 * (attempt + 1);
      console.log(
        `GDELT rate-limite (429), nouvelle tentative dans ${wait}s…`,
      );
      await sleepFn(wait * 1000);
      continue;
    }
    if (!response.ok) {
      throw new GdeltError(
        `GDELT a répondu HTTP ${response.status}. L'API est partagée et limitée : ` +
          "réessayez dans quelques minutes, ou réduisez --max / resserrez --query.",
      );
    }
    const body = await response.text();
    try {
      const parsed = JSON.parse(body) as { articles?: GdeltArticle[] };
      return parsed.articles ?? [];
    } catch {
      if (attempt < attempts - 1) {
        const wait = 10 * (attempt + 1);
        console.log(
          `GDELT a renvoyé une réponse illisible, nouvelle tentative dans ${wait}s…`,
        );
        await sleepFn(wait * 1000);
        continue;
      }
      const apercu = body.slice(0, 120).replace(/\s+/g, " ").trim();
      throw new GdeltError(
        `GDELT a renvoyé une réponse non JSON (${apercu}…) après ${attempts} ` +
          "tentatives : rate-limit sans code 429 ou requête refusée. " +
          "Réessayez plus tard ou resserrez --query.",
      );
    }
  }
  return [];
}

export function parseSeenDate(seendate: string | null | undefined): string | null {
  if (!seendate || seendate.length < 8 || !/^\d{8}/.test(seendate.slice(0, 8))) {
    return null;
  }
  const d = seendate.slice(0, 8);
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}

export function toRaw(article: GdeltArticle): RawIncident {
  const url = article.url;
  return new RawIncident({
    connector: "gdelt",
    external_id: url,
    title: article.title || url,
    url,
    publisher: article.domain ?? null,
    published_at: parseSeenDate(article.seendate),
    payload: article,
  });
}

export async function collect(
  timespan = "7d",
  maxrecords = 50,
  query: string = DEFAULT_QUERY,
  fetchImpl: typeof fetch = fetch,
  sleepFn: (ms: number) => Promise<void> = sleep,
): Promise<RawIncident[]> {
  const articles = await fetchArticles(
    timespan,
    maxrecords,
    query,
    fetchImpl,
    sleepFn,
  );
  return articles.map(toRaw);
}
