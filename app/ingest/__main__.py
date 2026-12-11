"""CLI d'ingestion : python -m app.ingest --source gdelt [--timespan 7d] [--max 50]"""

import argparse

from .. import db
from . import acled, base, gdelt

SOURCES = {"acled": acled, "gdelt": gdelt}


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingestion de candidats depuis les sources tierces")
    parser.add_argument("--source", choices=sorted(SOURCES), required=True)
    parser.add_argument("--timespan", default="7d", help="fenêtre (ex. 7d ; ACLED : 30d)")
    parser.add_argument("--max", type=int, default=50, dest="max_records")
    parser.add_argument("--query", default=None, help="requête GDELT personnalisée")
    args = parser.parse_args()

    connector = SOURCES[args.source]
    query = args.query or connector.DEFAULT_QUERY
    try:
        raws = connector.collect(args.timespan, args.max_records, query)
    except RuntimeError as error:
        raise SystemExit(f"Ingestion interrompue : {error}")

    conn = db.ensure_db()
    inserted, skipped = base.stage_many(conn, raws)
    conn.commit()
    pending = conn.execute(
        "SELECT COUNT(*) FROM staging_incidents WHERE status = 'pending'"
    ).fetchone()[0]
    conn.close()
    print(
        f"[{args.source}] {len(raws)} candidats : {inserted} nouveaux en attente, "
        f"{skipped} doublons ignorés. File de validation : {pending}."
    )


if __name__ == "__main__":
    main()
