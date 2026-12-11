# Carte des opérations de la Russie en Europe (2010 → aujourd'hui)

Application MVP : carte interactive des incidents attribués (ou suspectés) à la Russie
en Europe et à ses abords depuis 2010, avec base de données sourcée et indice de gravité
automatique. **100 % TypeScript**, géré par **pnpm** (workspace `server` + `web`).

## Démarrage

```bash
pnpm install
pnpm build          # typecheck + build du front (packages/web/dist)
pnpm start          # API + front sur http://localhost:8000
```

Développement :

```bash
pnpm dev            # serveur (tsx watch, :8000) + front Vite (:5173, proxy /api)
```

Tests :

```bash
pnpm test           # vitest (60 tests : scoring, API, migration, ingestion, staging)
```

Base de données :

```bash
pnpm seed           # crée data/app.db et insère le jeu de données initial
pnpm seed -- --rescore   # recalcule tous les scores
```

## Structure

```
packages/
  server/                 API Fastify + SQLite (better-sqlite3), tests vitest
    src/
      taxonomy.ts         taxonomie (domaines, méthodes, zones, attributions)
      scoring.ts          calcul de l'indice de gravité
      db.ts               schéma SQLite (conçu pour migrer vers PostgreSQL/PostGIS)
      seedData.ts         jeu de données initial sourcé (27 incidents, 2014→2025, enrichis :
                          acteur présumé, traités violés, trajectoires)
      server.ts           API (/api/incidents, /api/incidents/geojson, /api/stats)
      seed.ts, seedCli.ts initialisation (réinsertion + rescore automatiques au démarrage)
      ingest/             connecteurs GDELT (sans compte) et ACLED (clé ou OAuth), CLI
    tests/                tests unitaires (vitest)
  web/                    front Vite + TypeScript (Leaflet, Chart.js, lucide)
    src/main.ts           carte sombre : panneau latéral (recherche, presets, fenêtre
                          temporelle, journal), dossier de détail latéral, graphiques
                          Chart.js (cliquer sur une colonne filtre la carte), trajectoires,
                          couche infrastructures critiques, comparateur côte à côte, export JSON
```

## Taxonomie

Aucune norme internationale unique n'existe ; les référentiels partiels sont
ACLED (violence politique), GTD (fermé depuis 2021), MITRE ATT&CK (cyber) et les
taxonomies FIMI/Hybrid CoE (ingérence). Le projet utilise donc une taxonomie
maison à deux niveaux, alignée sur ces référentiels :

| Domaine | Exemples de méthodes |
|---|---|
| `MILITAIRE` | `SURFACE_TO_AIR`, `DRONE_INCURSION`, `VIOLATION_ESPACE_AERIEN`, `ATTAQUE_CIVILS` |
| `CYBER` | `ESPIONNAGE`, `SABOTAGE_WIPER` |
| `MARITIME_INFRA` | `SABOTAGE_INFRA`, `COUPURE_CABLE`, `SABOTAGE_FERROVIAIRE` |
| `AERIEN_GNSS` | `BOUILLAGE_GNSS` |
| `INFORMATION` | `FIMI` |
| `AGENT_COVERT` | `ASSASSINAT`, `EMPOISONNEMENT`, `ENLEVEMENT`, `SABOTAGE_EXPLOSIF`, `INCENDIE_CRIMINEL`, `COUP_ETAT` |

Chaque incident porte un niveau d'attribution : `justice` (condamnation /
investigation judiciaire conclue) > `officiel` (attribution gouvernementale ou
alliance) > `faisceau_d_indices` > `dispute` (attribution contestée / aucune).

## Indice de gravité

Formule pondérée appliquée automatiquement à l'insertion :

```
Score brut = min(10, 2 + W_zone + W_humain + W_escalade)
Score final = Score brut × multiplicateur d'attribution
```

| Composante | Valeurs |
|---|---|
| W_zone | +0 zone de conflit actif (Ukraine) · +2 pays tiers hors UE/OTAN · +3 espace aérien/maritime/territoire UE ou OTAN |
| W_humain | +0 aucun · +2 blessés ou dégâts matériels critiques · +4 au moins 1 mort · +6 plus de 10 morts (MH17, Boutcha…) |
| W_escalade | +2 si interception armée, activation de l'Article 4 OTAN, ou violation d'un traité majeur |
| Multiplicateur | ×1.0 justice · ×0.95 officiel · ×0.7 faisceau d'indices · ×0.6 contesté |

Deux indices sont calculés pour chaque incident :

- **Gravité Europe** (`score`) : formule complète ci-dessus, mesure la menace pesant
  sur le territoire UE/OTAN (W_zone domine) ;
- **Gravité absolue** (`absolute_score`) : `min(10, 2 + W_humain + W_escalade) × multiplicateur`,
  sans W_zone — mesure la gravité intrinsèque de l'acte (MH17 et Boutcha y rejoignent
  le niveau des assassinats en Europe).

Le score est recalculable à tout moment (`pnpm seed -- --rescore`) : un incident
« suspecté » requalifié « confirmé » voit sa gravité actualisée, ce qui préserve
l'objectivité dans le temps.

## Sources

Chaque incident référence au moins une source (URL + éditeur + date), stockée
dans la table `sources` et jointe via `incident_sources`. Le jeu initial s'appuie
sur : Wikipedia (pages vérifiées), BBC, Euronews, NATO.int, GPSJam, AP, IISS,
EUvsDisinfo. Les enrichissements prévus : ACLED, CERT-EU, EUvsDisinfo en batch,
données AIS.

## Ingestion automatisée

Les connecteurs transforment des données tierces en **candidats** (`staging_incidents`,
statut `pending`), jamais directement dans la base publique : un humain fixe le
domaine, la méthode, la zone et l'attribution avant promotion.

```
# Collecter les candidats (GDELT, sans clé ni compte)
pnpm ingest --source gdelt --timespan 7d --max 50

# Revoir la file (ou via GET /api/staging)
sqlite3 data/app.db "SELECT id, title, source_url FROM staging_incidents WHERE status='pending'"

# Valider avec la taxonomie (POST) ou rejeter
curl -X POST localhost:8000/api/staging/12/validate \
  -H 'Content-Type: application/json' \
  -d '{"domain":"MARITIME_INFRA","method":"COUPURE_CABLE","zone":"nato_eu","lat":55.9,"lon":19.5}'
curl -X POST localhost:8000/api/staging/13/reject
```

- **GDELT DOC 2.0** (`packages/server/src/ingest/gdelt.ts`) : index mondial d'articles
  de presse, requête par défaut centrée Russie × actions hybrides × Europe.
  Personnalisable via `--query`. Un article est un *lead*, pas un incident :
  la validation est obligatoire.
- **ACLED** (`packages/server/src/ingest/acled.ts`) : incidents armés structurés et
  géolocalisés. Nécessite un compte gratuit (https://acleddata.com/register/) puis :

  ```
  export ACLED_EMAIL="vous@exemple.fr"
  export ACLED_KEY="votre-cle-d-acces"        # clé visible dans votre espace ACLED
  # ou : export ACLED_PASSWORD="..."          # mode OAuth (token demandé à chaque exécution)

  pnpm ingest --source acled --timespan 30d
  ```

  Seuls les événements impliquant un acteur russe (actor1/actor2) sont stagés,
  avec zone proposée automatiquement (UE/OTAN, pays tiers, zone de conflit).
  La source de presse originale citée par ACLED est conservée dans le payload
  (`original_source`) : ajoutez son URL à la validation quand c'est possible.
- **Déduplication** : hash `connecteur:identifiant externe` unique en base ;
  relancer l'ingestion est idempotent.
- **Traçabilité** : le candidat conserve l'URL source, l'éditeur et la charge
  utile brute (JSON `payload`), même après rejet.
- Connecteurs prévus ensuite : EUvsDisinfo (serveur MCP sur demande),
  GPSJam (données ADS-B).

## Feuille de route

1. Migration SQLite → PostgreSQL/PostGIS (le schéma est prêt pour PostGIS).
2. Connecteurs d'ingestion : EUvsDisinfo (dataset), GPSJam (grille journalière),
   flux RSS des ministères et procureurs.
3. Table `attribution_history` pour tracer l'évolution des attributions.
4. Détection de doublons (même incident rapporté par plusieurs sources).
5. Prise en charge des incidents sans coordonnée précise (polylignes / zones).
