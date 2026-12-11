import { RawIncident } from "./base.js";

export const READ_URL = "https://acleddata.com/api/acled/read";
export const TOKEN_URL = "https://acleddata.com/oauth/token";

export class AcledError extends Error {}

const RUSSIA_ACTOR_RE = /Russia/i;

const EU_NATO_COUNTRIES = new Set([
  "Albania", "Belgium", "Bulgaria", "Croatia", "Czech Republic", "Denmark",
  "Estonia", "Finland", "France", "Germany", "Greece", "Hungary", "Iceland",
  "Italy", "Latvia", "Lithuania", "Luxembourg", "Montenegro", "Netherlands",
  "North Macedonia", "Norway", "Poland", "Portugal", "Romania", "Slovakia",
  "Slovenia", "Spain", "Sweden", "Turkey", "United Kingdom",
]);

const THIRD_COUNTRIES = new Set([
  "Bosnia and Herzegovina", "Georgia", "Armenia", "Azerbaijan", "Kosovo",
  "Moldova", "Serbia", "Switzerland",
]);

const CONFLICT_COUNTRIES = new Set(["Belarus", "Russia", "Ukraine"]);

export interface AcledEvent {
  event_id_cnty?: string;
  event_date?: string;
  event_type?: string;
  sub_event_type?: string;
  actor1?: string;
  actor2?: string;
  country?: string;
  location?: string;
  latitude?: string;
  longitude?: string;
  fatalities?: string;
  notes?: string;
  source?: string;
  [key: string]: unknown;
}

export function guessZone(country: string | null | undefined): string | null {
  if (!country) return null;
  if (EU_NATO_COUNTRIES.has(country)) return "nato_eu";
  if (THIRD_COUNTRIES.has(country)) return "third_country";
  if (CONFLICT_COUNTRIES.has(country)) return "conflict";
  return null;
}

export interface AcledCredentials {
  email: string;
  key: string | null;
  password: string | null;
}

export function credentials(env: NodeJS.ProcessEnv = process.env): AcledCredentials {
  const email = env.ACLED_EMAIL;
  const key = env.ACLED_KEY ?? null;
  const password = env.ACLED_PASSWORD ?? null;
  if (!email || !(key || password)) {
    throw new AcledError(
      "Identifiants ACLED manquants. Créez un compte sur https://acleddata.com/register/ " +
        "puis exportez ACLED_EMAIL et ACLED_KEY (clé d'accès), " +
        "ou ACLED_EMAIL + ACLED_PASSWORD (OAuth).",
    );
  }
  return { email, key, password };
}

export async function oauthToken(
  email: string,
  password: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const body = new URLSearchParams({
    username: email,
    password,
    grant_type: "password",
    client_id: "acled",
  });
  let response: Response;
  try {
    response = await fetchImpl(TOKEN_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new AcledError(
      `Authentification OAuth ACLED échouée : ${(error as Error).message}`,
    );
  }
  if (!response.ok) {
    throw new AcledError(
      `Authentification OAuth ACLED échouée (HTTP ${response.status}) : ` +
        "vérifiez ACLED_EMAIL et ACLED_PASSWORD.",
    );
  }
  const payload = (await response.json()) as { access_token: string };
  return payload.access_token;
}

export async function fetchEvents(
  days = 30,
  maxrecords = 500,
  fetchImpl: typeof fetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
): Promise<AcledEvent[]> {
  const { email, key, password } = credentials(env);
  const now = new Date();
  const start = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const end = now.toISOString().slice(0, 10);
  const params = new URLSearchParams({
    limit: String(Math.min(maxrecords, 1000)),
    event_date: `${start}:${end}`,
    event_date_where: "BETWEEN",
    fields:
      "event_id_cnty|event_date|event_type|sub_event_type|actor1|actor2|" +
      "country|location|latitude|longitude|fatalities|notes|source",
  });
  const headers: Record<string, string> = {
    "User-Agent": "russie-operations-europe/0.1",
  };
  if (key) {
    params.set("email", email);
    params.set("key", key);
  } else {
    headers.Authorization = `Bearer ${await oauthToken(email, password!, fetchImpl)}`;
  }
  const response = await fetchImpl(`${READ_URL}?${params}`, {
    headers,
    signal: AbortSignal.timeout(60_000),
  });
  const payload = (await response.json()) as {
    data?: AcledEvent[];
    error?: string;
    status?: string;
  };
  if (!Array.isArray(payload.data)) {
    throw new AcledError(
      `Réponse ACLED inattendue : ${payload.error || payload.status}`,
    );
  }
  return payload.data;
}

export function toRaw(event: AcledEvent): RawIncident {
  const title = `${event.event_type ?? "Événement"} à ${event.location ?? "?"}, ${event.country ?? "?"}`;
  return new RawIncident({
    connector: "acled",
    external_id:
      event.event_id_cnty ??
      (event.event_date ?? "") + (event.location ?? ""),
    title,
    url: "https://acleddata.com/data/",
    publisher: "ACLED",
    published_at: event.event_date ?? null,
    description: (event.notes ?? "").slice(0, 1000),
    country: event.country ?? null,
    payload: {
      ...event,
      proposed_zone: guessZone(event.country),
      original_source: event.source,
    },
  });
}

export function isRussianOperation(event: AcledEvent): boolean {
  const actors = `${event.actor1 ?? ""} ${event.actor2 ?? ""}`;
  return RUSSIA_ACTOR_RE.test(actors);
}

export async function collect(
  timespan = "30d",
  maxrecords = 500,
  _query: string | null = null,
  fetchImpl: typeof fetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
): Promise<RawIncident[]> {
  const days = timespan.endsWith("d") ? parseInt(timespan.slice(0, -1), 10) : 30;
  const events = await fetchEvents(days, maxrecords, fetchImpl, env);
  return events.filter(isRussianOperation).map(toRaw);
}
