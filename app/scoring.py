"""Indices de gravité.

Gravité Europe : Score = min(10, 2 + W_zone + W_humain + W_escalade) × attribution
Gravité absolue : Score = min(10, 2 + W_humain + W_escalade) × attribution
(mesure intrinsèque de l'acte, sans pondération territoriale)
"""

from . import taxonomy


def w_zone(zone: str) -> float:
    if zone not in taxonomy.ZONES:
        raise ValueError(f"Zone inconnue : {zone}")
    return taxonomy.ZONES[zone]["weight"]


def w_humain(dead: int, wounded: int, critical_damage: bool) -> float:
    if dead > 10:
        return 6.0
    if dead > 0:
        return 4.0
    if wounded > 0 or critical_damage:
        return 2.0
    return 0.0


def w_escalade(escalations: list[str]) -> float:
    if not escalations:
        return 0.0
    unknown = set(escalations) - set(taxonomy.ESCALATION_FLAGS)
    if unknown:
        raise ValueError(f"Flags d'escalade inconnus : {sorted(unknown)}")
    return 2.0


def attribution_multiplier(attribution: str) -> float:
    if attribution not in taxonomy.ATTRIBUTION_LEVELS:
        raise ValueError(f"Niveau d'attribution inconnu : {attribution}")
    return taxonomy.ATTRIBUTION_LEVELS[attribution]["multiplier"]


def compute_score(
    zone: str,
    dead: int,
    wounded: int,
    critical_damage: bool,
    escalations: list[str],
    attribution: str,
) -> dict:
    """Calcule l'indice de gravité d'un incident.

    Retourne les scores bruts (plafonnés à 10) et les scores finaux pondérés par
    la confiance d'attribution, plus le détail des composantes pour l'audit.
    """
    w_z = w_zone(zone)
    w_h = w_humain(dead, wounded, critical_damage)
    w_e = w_escalade(escalations)
    raw = min(taxonomy.MAX_SCORE, 2.0 + w_z + w_h + w_e)
    raw_abs = min(taxonomy.MAX_SCORE, 2.0 + w_h + w_e)
    m = attribution_multiplier(attribution)
    return {
        "raw_score": round(raw, 2),
        "score": round(raw * m, 2),
        "raw_absolute_score": round(raw_abs, 2),
        "absolute_score": round(raw_abs * m, 2),
        "attribution_multiplier": m,
        "components": {"W_zone": w_z, "W_humain": w_h, "W_escalade": w_e},
    }
