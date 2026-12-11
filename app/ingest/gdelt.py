"""Connecteur GDELT DOC 2.0 (api.gdeltproject.org, sans clé ni compte).

Interroge l'index mondial d'articles de presse sur nos mots-clés et stage
chaque article comme candidat brut (lead) à valider. Un article n'est pas
un incident : le domaine, la méthode et l'attribution sont fixés à la
validation humaine.
"""

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

from .base import RawIncident

MAX_WAIT_S = 120

API_URL = "https://api.gdeltproject.org/api/v2/doc/doc"

DEFAULT_QUERY = (
    '(russia OR kremlin OR "russian forces") '
    '(sabotage OR arson OR poisoning OR jamming OR "airspace violation" '
    'OR cyberattack OR "undersea cable" OR "drone incursion") '
    '(europe OR baltic OR NATO OR poland OR estonia OR latvia OR lithuania '
    'OR finland OR germany OR france OR sweden OR denmark OR moldova) sourcelang:eng'
)


def retry_after_seconds(error: urllib.error.HTTPError) -> int | None:
    """Lit le header Retry-After (secondes ou date HTTP), borné à MAX_WAIT_S."""
    value = error.headers.get("Retry-After") if error.headers else None
    if not value:
        return None
    value = value.strip()
    if value.isdigit():
        return min(int(value), MAX_WAIT_S)
    try:
        target = parsedate_to_datetime(value)
        delta = (target - datetime.now(timezone.utc)).total_seconds()
        return max(0, min(int(delta), MAX_WAIT_S))
    except (TypeError, ValueError):
        return None


def fetch(timespan: str = "7d", maxrecords: int = 50, query: str = DEFAULT_QUERY) -> list[dict]:
    params = urllib.parse.urlencode(
        {
            "query": query,
            "mode": "artlist",
            "format": "json",
            "timespan": timespan,
            "maxrecords": min(maxrecords, 250),
            "sort": "datedesc",
        }
    )
    request = urllib.request.Request(
        f"{API_URL}?{params}",
        headers={"User-Agent": "russie-operations-europe/0.1 (open data ingest)"},
    )
    attempts = 3
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                body = response.read()
        except urllib.error.HTTPError as error:
            if error.code == 429 and attempt < attempts - 1:
                wait = retry_after_seconds(error) or 10 * (attempt + 1)
                print(f"GDELT rate-limite (429), nouvelle tentative dans {wait}s…")
                time.sleep(wait)
                continue
            raise RuntimeError(
                f"GDELT a répondu HTTP {error.code}. L'API est partagée et limitée : "
                "réessayez dans quelques minutes, ou réduisez --max / resserrez --query."
            ) from error
        try:
            return json.loads(body.decode("utf-8")).get("articles", [])
        except json.JSONDecodeError as error:
            if attempt < attempts - 1:
                wait = 10 * (attempt + 1)
                print(f"GDELT a renvoyé une réponse illisible, nouvelle tentative dans {wait}s…")
                time.sleep(wait)
                continue
            apercu = body[:120].decode("utf-8", "replace").strip()
            raise RuntimeError(
                f"GDELT a renvoyé une réponse non JSON ({apercu!r}…) après {attempts} "
                "tentatives : rate-limit sans code 429 ou requête refusée. "
                "Réessayez plus tard ou resserrez --query."
            ) from error


def parse_seen_date(seendate: str | None) -> str | None:
    """'20261201T120000Z' -> '2026-12-01'."""
    if not seendate or len(seendate) < 8 or not seendate[:8].isdigit():
        return None
    d = seendate[:8]
    return f"{d[:4]}-{d[4:6]}-{d[6:8]}"


def to_raw(article: dict) -> RawIncident:
    url = article["url"]
    return RawIncident(
        connector="gdelt",
        external_id=url,
        title=article.get("title") or url,
        url=url,
        publisher=article.get("domain"),
        published_at=parse_seen_date(article.get("seendate")),
        payload=article,
    )


def collect(timespan: str = "7d", maxrecords: int = 50, query: str = DEFAULT_QUERY) -> list[RawIncident]:
    return [to_raw(article) for article in fetch(timespan, maxrecords, query)]
