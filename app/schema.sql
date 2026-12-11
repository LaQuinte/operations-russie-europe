CREATE TABLE IF NOT EXISTS sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL UNIQUE,
    publisher TEXT NOT NULL,
    title TEXT,
    published_at TEXT,
    archived_url TEXT
);

CREATE TABLE IF NOT EXISTS incidents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    country TEXT NOT NULL,
    lat REAL,
    lon REAL,
    domain TEXT NOT NULL,
    method TEXT NOT NULL,
    zone TEXT NOT NULL,
    dead INTEGER NOT NULL DEFAULT 0,
    wounded INTEGER NOT NULL DEFAULT 0,
    critical_damage INTEGER NOT NULL DEFAULT 0,
    escalations TEXT NOT NULL DEFAULT '[]',
    attribution TEXT NOT NULL,
    raw_score REAL NOT NULL,
    score REAL NOT NULL,
    raw_absolute_score REAL NOT NULL DEFAULT 0,
    absolute_score REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS incident_sources (
    incident_id TEXT NOT NULL REFERENCES incidents(id),
    source_id INTEGER NOT NULL REFERENCES sources(id),
    PRIMARY KEY (incident_id, source_id)
);

CREATE INDEX IF NOT EXISTS idx_incidents_occurred ON incidents(occurred_at);
CREATE INDEX IF NOT EXISTS idx_incidents_domain ON incidents(domain);
CREATE INDEX IF NOT EXISTS idx_incidents_score ON incidents(score);
