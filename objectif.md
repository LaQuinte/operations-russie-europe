# Objectif du projet

## Le besoin

Visualiser sur une carte d'Europe **toutes les opérations attribuables à la Russie
de 2010 à aujourd'hui** : frappes et attaques militaires, bombes, drones, explosions,
interférences et violations d'espace aérien, sabotages (câbles sous-marins, voies
ferroviaires, infrastructures), flux non conventionnels, assassinats et empoisonnements,
cyberattaques, opérations spatiales, ingérence informationnelle…

Deux exigences fondatrices :

1. **Tout est récupérable d'Internet** : chaque incident est sourcé, avec conservation
   soigneuse des URLs (et de l'éditeur) dans la base.
2. **Une gravité quantifiée et auditable** : un indice calculé automatiquement par une
   formule explicite, jamais attribué à la main, et affiché avec le détail de son calcul.

## Périmètre fonctionnel

| Brique | Contenu |
|---|---|
| Carte | Leaflet, fond Esri Dark Gray (sans clé API) avec bascule OSM sombre (filtre CSS), marqueurs colorés par gravité, trajectoires cinétiques, couche d'infrastructures critiques (câbles, gazoducs, corridors, zone GNSS Baltique) |
| Panneau latéral | Recherche plein texte, 4 scénarios d'analyse rapides (presets), filtres domaine / zone / attribution / gravité min. / fenêtre temporelle / cas létaux, journal chronologique cliquable |
| Dossier de détail | Panneau glissant à droite au clic sur un événement : scores, domaine, typologie, zone, fiabilité, bilan humain, coordonnées, acteur présumé, escalades, analyse, détail du calcul, sources cliquables, traités violés |
| Graphiques | Chart.js : incidents par année (militaire vs autres), attribution × gravité — cliquer sur une colonne filtre la carte |
| Comparateur | Sélection de 2 incidents dans le journal, comparaison côte à côte (scores, acteur, bilan, traités…) |
| Indice de gravité | Échelle /10, double lecture : **gravité Europe** (avec pondération territoriale) et **gravité absolue** (menace intrinsèque, sans W_zone) |
| Ingestion | Connecteurs GDELT (sans compte) et ACLED (clé ou OAuth), file de validation humaine (`staging_incidents`) avec promotion ou rejet, déduplication par hash |
| Export | Export JSON des incidents filtrés |

## Formule de gravité (échelle /10)

- **Gravité Europe** = min(10, 2 + W_zone + W_humain + W_escalade) × mult_confiance
- **Gravité absolue** = min(10, 2 + W_humain + W_escalade) × mult_confiance

| Composante | Valeurs |
|---|---|
| W_zone | 0 (zone de conflit) · 2 (pays tiers) · 3 (espace UE/OTAN) |
| W_humain | 0 · 2 (blessés ou dégâts critiques) · 4 (1–10 morts) · 6 (> 10 morts) |
| W_escalade | +2 si au moins un signal (article 4 OTAN, expulsion diplomatique, etc., compté une seule fois) |
| mult_confiance | justice 1.0 · officiel 0.95 · faisceau d'indices 0.7 · disputé 0.6 |

La W_zone à 0 en zone de conflit est volontaire : l'indice mesure la **menace pour
l'Europe**, pas la violence brute du conflit. La gravité absolue complète la lecture.

## État actuel

- **100 % TypeScript** : workspace pnpm — API Fastify (`packages/server`) et front Vite (`packages/web`)
- 27 incidents sourcés (2014 → 2025), enrichis acteur / traités / trajectoires
- 60 tests unitaires vitest (scoring, API, migration, ingestion, erreurs de staging)
- Base auto-réparatrice : réinsertion du seed + rescore au démarrage, migrations de colonnes automatiques
- Ingestion GDELT opérationnelle sans compte (retry 429, support Retry-After, corps non JSON géré) ;
  ACLED prêt (envoyer `ACLED_EMAIL` + `ACLED_KEY` ou `ACLED_PASSWORD`)

## Évolutions possibles

### Données
- **Couverture 2026** : intégrer les incursions de drones baltes (attribution délicate :
  souvent des drones ukrainiens déroutés par brouillage russe — à classer « disputé/faisceau »)
- **Connecteur EUvsDisinfo** : bloqué par Cloudflare en CLI ; à reprendre via leur MCP ou un export
- **Extraction de l'acteur** dans les connecteurs (GRU/FSB/unités) pour les incidents ingérés
- **Déduplication inter-sources** : rapprocher un même événement vu par ACLED et GDELT

### Modèle
- **Scission décès civils / militaires** dans le bilan (nécessite une décision de formule)
- **Historique d'attribution** (`attribution_history`) : tracer l'évolution d'un dossier
  (faisceau → officiel → justice) dans le temps

### Infrastructure
- **Migration PostgreSQL/PostGIS** : le schéma est déjà conçu pour ça (géométries, index spatiaux)
- **Ingestion planifiée** (mode cron, silencieux sur rate-limit) et notifications sur nouveaux candidats
- **Archivage des sources** (URLs archivées, capture au moment de l'ingestion) contre le link-rot

### Interface
- Fiches de flux « flux hybrides » (origine → cible, ex. Moscou → cible) comme la référence STRAT-OSINT
- Vue timeline dédiée, filtres par acteur et par traité violé
- Mode alerte : surlignage des incidents récents (< 30 jours)
