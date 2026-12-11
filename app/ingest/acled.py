"""Connecteur ACLED (acleddata.com) — incidents armés structurés et géolocalisés.

Authentification : soit une clé d'accès (ACLED_EMAIL + ACLED_KEY), soit OAuth
(ACLED_EMAIL + ACLED_PASSWORD, token demandé à chaque exécution). Le compte
gratuit s'obtient sur https://acleddata.com/register/.

Seuls les événements impliquant un acteur russe (champs actor1/actor2) sont
stagés. Un événement ACLED est déjà quasi un incident : le validateur confirme
le domaine, la méthode, la zone, l'attribution et le bilan humain.
"""

import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta

from .base import RawIncident

READ_URL = "https://acleddata.com/api/acled/read"
TOKEN_URL = "https://acleddata.com/oauth/token"

RUSSIA_ACTOR_RE = re.compile(r"Russia", re.IGNORECASE)

EU_NATO_COUNTRIES = {
    "Albania", "Belgium", "Bulgaria", "Croatia", "Czech Republic", "Denmark",
    "Estonia", "Finland", "France", "Germany", "Greece", "Hungary", "Iceland",
    "Italy", "Latvia", "Lithuania", "Luxembourg", "Montenegro", "Netherlands",
    "North Macedonia", "Norway", "Poland", "Portugal", "Romania", "Slovakia",
    "Slovenia", "Spain", "Sweden", "Turkey", "United Kingdom",
}
THIRD_COUNTRIES = {
    "Bosnia and Herzegovina", "Georgia", "Armenia", "Azerbaijan", "Kosovo",
    "Moldova", "Serbia", "Switzerland",
}
CONFLICT_COUNTRIES = {"Belarus", "Russia", "Ukraine"}


def guess_zone(country: str | None) -> str | None:
    if not country:
        return None
    if country in EU_NATO_COUNTRIES:
        return "nato_eu"
    if country in THIRD_COUNTRIES:
        return "third_country"
    if country in CONFLICT_COUNTRIES:
        return "conflict"
    return None


def _credentials() -> tuple[str, str | None, str | None]:
    email = os.environ.get("ACLED_EMAIL")
    key = os.environ.get("ACLED_KEY")
    password = os.environ.get("ACLED_PASSWORD")
    if not email or not (key or password):
        raise RuntimeError(
            "Identifiants ACLED manquants. Créez un compte sur https://acleddata.com/register/ "
            "puis exportez ACLED_EMAIL et ACLED_KEY (clé d'accès), "
            "ou ACLED_EMAIL + ACLED_PASSWORD (OAuth)."
        )
    return email, key, password


def _oauth_token(email: str, password: str) -> str:
    body = urllib.parse.urlencode(
        {"username": email, "password": password, "grant_type": "password", "client_id": "acled"}
    ).encode()
    request = urllib.request.Request(TOKEN_URL, data=body, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))["access_token"]
    except urllib.error.HTTPError as error:
        raise RuntimeError(
            f"Authentification OAuth ACLED échouée (HTTP {error.code}) : "
            "vérifiez ACLED_EMAIL et ACLED_PASSWORD."
        ) from error


def fetch(days: int = 30, maxrecords: int = 500) -> list[dict]:
    email, key, password = _credentials()
    start = (date.today() - timedelta(days=days)).isoformat()
    end = date.today().isoformat()
    params = {
        "limit": min(maxrecords, 1000),
        "event_date": f"{start}:{end}",
        "event_date_where": "BETWEEN",
        "fields": (
            "event_id_cnty|event_date|event_type|sub_event_type|actor1|actor2|"
            "country|location|latitude|longitude|fatalities|notes|source"
        ),
    }
    headers = {"User-Agent": "russie-operations-europe/0.1"}
    if key:
        params["email"] = email
        params["key"] = key
    else:
        headers["Authorization"] = f"Bearer {_oauth_token(email, password)}"
    url = f"{READ_URL}?{urllib.parse.urlencode(params)}"
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=60) as response:
        payload = json.loads(response.read().decode("utf-8"))
    if not isinstance(payload.get("data"), list):
        raise RuntimeError(
            f"Réponse ACLED inattendue : {payload.get('error') or payload.get('status')}"
        )
    return payload["data"]


def to_raw(event: dict) -> RawIncident:
    title = f"{event.get('event_type', 'Événement')} à {event.get('location', '?')}, {event.get('country', '?')}"
    return RawIncident(
        connector="acled",
        external_id=event.get("event_id_cnty") or event["event_date"] + event.get("location", ""),
        title=title,
        url="https://acleddata.com/data/",
        publisher="ACLED",
        published_at=event.get("event_date"),
        description=(event.get("notes") or "")[:1000],
        country=event.get("country"),
        payload={
            **event,
            "proposed_zone": guess_zone(event.get("country")),
            "original_source": event.get("source"),
        },
    )


def is_russian_operation(event: dict) -> bool:
    actors = f"{event.get('actor1') or ''} {event.get('actor2') or ''}"
    return bool(RUSSIA_ACTOR_RE.search(actors))


def collect(timespan: str = "30d", maxrecords: int = 500, query: str | None = None) -> list[RawIncident]:
    days = int(timespan.rstrip("d")) if timespan.endswith("d") else 30
    events = fetch(days, maxrecords)
    return [to_raw(event) for event in events if is_russian_operation(event)]
