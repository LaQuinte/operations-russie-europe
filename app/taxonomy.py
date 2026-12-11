"""Taxonomie du projet : domaines, méthodes, zones, niveaux d'attribution."""

DOMAINS = {
    "MILITAIRE": "Attaques et provocations militaires directes",
    "CYBER": "Cyberattaques : espionnage, sabotage, ingérence numérique",
    "MARITIME_INFRA": "Sabotage maritime et d'infrastructures critiques",
    "AERIEN_GNSS": "Violations d'espace aérien et brouillage GNSS",
    "INFORMATION": "Ingérence informationnelle (FIMI, désinformation)",
    "AGENT_COVERT": "Actions covert : assassinats, empoisonnements, sabotage, coups d'État",
}

METHODS = {
    "MILITAIRE": [
        "SURFACE_TO_AIR",
        "DRONE_INCURSION",
        "VIOLATION_ESPACE_AERIEN",
        "FRAPPE_MISSILAIRE",
        "ATTAQUE_CIVILS",
    ],
    "CYBER": ["ESPIONNAGE_CYBER", "SABOTAGE_WIPER", "ATTAQUE_SATELLITE"],
    "MARITIME_INFRA": [
        "SABOTAGE_INFRA",
        "COUPURE_CABLE",
        "INCURSION_NAVALE",
        "SABOTAGE_FERROVIAIRE",
    ],
    "AERIEN_GNSS": ["BOUILLAGE_GNSS", "SPOOFING_GNSS"],
    "INFORMATION": ["FIMI", "DESINFORMATION_ELECTIONS"],
    "AGENT_COVERT": [
        "ASSASSINAT",
        "TENTATIVE_ASSASSINAT",
        "EMPOISONNEMENT",
        "ENLEVEMENT",
        "SABOTAGE_EXPLOSIF",
        "INCENDIE_CRIMINEL",
        "COUP_ETAT",
    ],
}

# W_zone : impact territorial
ZONES = {
    "conflict": {
        "weight": 0.0,
        "label": "Zone de conflit actif (Ukraine, territoires occupés)",
    },
    "third_country": {
        "weight": 2.0,
        "label": "Pays tiers hors UE/OTAN (Moldavie, Serbie…)",
    },
    "nato_eu": {
        "weight": 3.0,
        "label": "Territoire, espace aérien ou maritime UE/OTAN",
    },
}

# Multiplicateurs de confiance selon le niveau d'attribution
ATTRIBUTION_LEVELS = {
    "justice": {"multiplier": 1.0, "label": "Établi par une justice (condamnation, enquête conclue)"},
    "officiel": {"multiplier": 0.95, "label": "Attribution officielle (gouvernement, OTAN, UE)"},
    "faisceau_d_indices": {"multiplier": 0.7, "label": "Faisceau d'indices OSINT, sans attribution officielle"},
    "dispute": {"multiplier": 0.6, "label": "Attribution contestée ou non établie"},
}

# Réponses institutionnelles comptant pour W_escalade
ESCALATION_FLAGS = {
    "interception_armee": "Interception armée (drones abattus, jets engagés)",
    "article_4_otan": "Activation de l'Article 4 du traité OTAN",
    "violation_traite": "Violation d'un traité majeur (Chicago, UNCLOS…)",
}

MAX_SCORE = 10.0
