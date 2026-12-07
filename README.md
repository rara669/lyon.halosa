# Lyon Data

**Plateforme de données sur Lyon** — transports TCL, Vélo'v, météo et vie nocturne,
collectés en continu depuis l'open data, historisés, testés et exposés sur
[lyon-halosta.fr](https://lyon-halosta.fr) : en direct, en historique, en analyses
et sous forme de catalogue.

> Projet portfolio de data engineering, entièrement auto-hébergé sur un VPS
> (Docker Compose, ~500 Mo de RAM au repos).

## Architecture

```
 Sources (open data)          Orchestration            Stockage (PostgreSQL 17 + PostGIS)        Exposition
 ───────────────────          ─────────────            ───────────────────────────────────        ──────────
 data.grandlyon.com ─┐                                  raw.*      bronze · JSON brut           Next.js 16
   TCL, Vélo'v,      │        Dagster                   staging.*  silver · vues dbt typées     /            live
   territoire        ├──►  assets Python   ──────────►  marts.*    gold   · live, dims, faits,  /historique
 Open-Meteo         ─┤     + schedules                             analyses (dbt, testées)      /analyses
 OpenStreetMap      ─┤     + dagster-dbt                ops.*      catalogue, runs, tests       /catalogue
 OpenAgenda         ─┘                                                                          /sante
                                                          lecture seule (rôle web_reader) ◄────┘
 Caddy (HTTPS auto) ── lyon-halosta.fr → site · dagster.lyon-halosta.fr → UI Dagster (mot de passe)
```

| Couche | Outil | Rôle |
|---|---|---|
| Ingestion & orchestration | **Dagster** 1.13 (Python 3.13) | assets, schedules, lignage, observabilité |
| Stockage | **PostgreSQL 17 + PostGIS** | médaillon bronze / silver / gold + jointures spatiales |
| Transformation | **dbt** 1.11 | SQL versionné, modèles incrémentaux, ~35 tests de qualité, documentation |
| Exposition | **Next.js 16** (React 19, CSS Modules, Leaflet) | live auto-rafraîchi, réseau TCL, graphiques SVG accessibles |
| Infra | **Docker Compose + Caddy** | un VPS, HTTPS automatique, CI GitHub Actions |

## Données collectées

| Catégorie | Source | Fréquence | Accès |
|---|---|---|---|
| Vélo'v (≈ 460 stations) | data.grandlyon.com (WFS) | 5 min | libre |
| Météo actuelle et prévisions | Open-Meteo | 15 min | libre (CC BY 4.0) |
| Historique météo (réanalyse ERA5) | Open-Meteo Archive | quotidien, auto-rattrapage sur 1 an | libre |
| TCL : arrêts, tracés de toutes les lignes, parcs relais | data.grandlyon.com (WFS) | quotidien | libre |
| TCL : alertes trafic, prochains passages, occupation P+R | data.grandlyon.com (rdata) | 2 min | compte gratuit |
| TCL : retards de toutes les courses, positions des véhicules, alertes | [bus-tracker.fr](https://bus-tracker.fr) (GTFS-RT dérivé du SIRI SYTRAL) | 2 min | libre — **secours** de la source officielle |
| TCL : horaires théoriques (GTFS) | data.grandlyon.com, sinon export public ODbL ([transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/horaires-theoriques-du-reseau-transports-en-commun-lyonnais)) | quotidien, rechargé s'il change | libre |
| Arrondissements et communes | data.grandlyon.com (WFS) | quotidien | libre |
| Bars, pubs, boîtes de nuit | OpenStreetMap (Overpass, 3 miroirs) | quotidien | libre (ODbL) |
| Événements | OpenAgenda | quotidien | clé gratuite |

## Ce qui rend le projet intéressant

- **Bronze immuable en JSONB.** Chaque réponse d'API est stockée telle quelle
  (`raw.<source>` : `ingested_at`, `source_url`, `payload`). Un changement de format
  côté source ne casse jamais l'ingestion, et toutes les transformations peuvent être
  rejouées sans rappeler les API.
- **Parsing tolérant.** Les fonctions `util.try_local_ts` / `util.try_numeric` (créées
  par un hook dbt) transforment une valeur mal formée en `NULL` au lieu de faire échouer
  la vue ; ce sont les tests dbt qui signalent le problème.
- **Live sans attendre dbt.** Les modèles `marts.live_*` sont des vues sur le *dernier
  snapshot* (`max(id)` indexé) : le site affiche une donnée vieille de quelques secondes,
  pas d'une heure.
- **Historique qui survit à la purge.** Les faits (`fct_*`) sont incrémentaux
  (`delete+insert`, retraitement de la dernière heure) et protégés par
  `full_refresh: false` ; le brut haute fréquence est purgé (7 jours pour Vélo'v, 2 pour
  les passages TCL) sans perte d'historique agrégé.
- **Analyse sans biais grossier.** L'effet de la pluie sur Vélo'v est mesuré *à heure de
  la journée et type de jour égaux* (`mart_velov_vs_weather`) : il pleut plus souvent la
  nuit, quand personne ne roule — une comparaison brute confondrait les deux.
- **Réseau TCL complet (`/tcl`).** Carte des ~800 lignes (rendu canvas, tracés simplifiés
  par PostGIS : 2,8 Mo → 0,5 Mo compressés), offre théorique calculée depuis le GTFS selon
  les vraies règles de calendrier (`calendar` + exceptions `calendar_dates`, heures au-delà
  de 24:00), réseau de nuit, et ponctualité mesurée : retard pris par chaque course entre
  sa première annonce et son passage, régularité des intervalles (coefficient de variation).
  Le chargeur GTFS est testé avec un flux fictif (`pipelines/tests/gtfs_fixture.py`).
- **Deux sources temps réel, une seule vérité.** Le temps réel officiel (compte Grand
  Lyon) et un flux GTFS-RT public sont collectés en parallèle ; dbt retient, heure par heure,
  la source officielle quand elle a des relevés, sinon le secours (`int_tcl__alert_source_by_hour`,
  `live_tcl_alerts`). Le site affiche toujours la source utilisée.
- **GTFS « réaliste ».** Les jours types (mardi, vendredi, samedi, dimanche) sont choisis
  parmi les 4 prochaines occurrences comme la plus fournie en courses, pour ne pas décrire
  l'offre d'un mardi avec un 8 décembre (Fête des Lumières) ou un 1er janvier ; les courses
  de 0 h à 4 h sont rattachées à la nuit précédente (réseau de nuit, métro jusqu'à 2 h le
  week-end).
- **Spatial.** PostGIS rattache arrêts, stations, bars et événements à leur quartier
  (`st_contains` sur les polygones officiels, index GiST).
- **Observabilité de bout en bout.** Un hook `on-run-end` historise chaque modèle et test
  dbt (`ops.dbt_results`), Dagster exporte ses runs (`ops.pipeline_runs`) et un asset
  construit le catalogue (`ops.dataset_catalog`) depuis `information_schema` + le manifest
  dbt. Le site les affiche (`/sante`, `/catalogue`).
- **Sobre en ressources.** Exécuteur in-process, file de 2 runs max, purge des runs Dagster
  et des artefacts dbt, Next.js en sortie `standalone`, Postgres réglé « petite machine ».
- **Sécurité.** Le site se connecte avec un rôle en lecture seule limité à `marts` et
  `ops` ; aucune clé API n'est stockée en base (l'URL source est enregistrée sans la clé) ;
  l'UI Dagster est derrière un mot de passe.

**Choix assumé : pas de scraping de Shotgun / Resident Advisor.** Shotgun protège ses
pages contre les robots ; la plateforme ne contourne pas ce type de protection et
s'appuie sur OpenStreetMap + OpenAgenda pour la vie nocturne.

## Orchestration

| Job Dagster | Rythme | Contenu |
|---|---|---|
| `tcl_live` | 2 min | alertes + prochains passages (activé seulement si les identifiants existent) |
| `velov_live` | 5 min | snapshot Vélo'v |
| `weather_live` | 15 min | météo + export des runs Dagster |
| `marts_hourly` | chaque heure à :05 | `dbt build` (modèles + tests) + catalogue |
| `daily_refresh` | 4 h | référentiels TCL, quartiers, OSM, OpenAgenda, archive météo, purges |

## Structure

```
apps/web/            site Next.js (src/app : pages ; src/lib : accès BDD ; src/components : graphiques, cartes)
pipelines/
  lyon_pipelines/    assets Dagster (meteo, velov, tcl, geo, nightlife, dbt, ops), resources, schedules
  dbt/               models/staging, models/marts/{live,dimensions,facts,analyses}, macros, seeds, tests
  tests/             tests unitaires + chargement des définitions Dagster
infra/               docker-compose.yml, Caddyfile, init PostgreSQL
.github/workflows/   CI : lint + build du site, ruff + pytest + dbt build sur PostGIS éphémère
```

## Lancer en local

```bash
cd infra
cp .env.example .env              # changer les mots de passe
docker compose up -d --build
```

- Site : http://localhost:3000 · Dagster : http://localhost:3001
- Premier lancement : dans Dagster, *Materialize all* (ou attendre les schedules) pour
  remplir les référentiels et construire les marts sans attendre la nuit.

Développement du site hors Docker (contre le Postgres du compose) :

```bash
cd apps/web
echo 'DATABASE_URL=postgres://web_reader:<WEB_DB_PASSWORD>@localhost:5432/lyon' > .env.local
npm install && npm run dev
```

Développement des pipelines hors Docker :

```bash
cd pipelines
python -m venv .venv && . .venv/bin/activate && pip install -e ".[dev]"
set -a && . ../infra/.env && set +a && export POSTGRES_HOST=localhost POSTGRES_PORT=5432
dagster dev          # régénère le manifest dbt au démarrage
pytest && ruff check .
```

## Production (VPS)

1. DNS : `lyon-halosta.fr` et `dagster.lyon-halosta.fr` → IP du VPS.
2. `infra/.env` : vrais mots de passe, hash Caddy pour l'UI Dagster
   (`docker run --rm caddy:2-alpine caddy hash-password -p '…'`).
3. `cd infra && docker compose --profile prod up -d --build`.
4. Optionnel : `GRANDLYON_USER` / `GRANDLYON_PASSWORD` (TCL temps réel),
   `OPENAGENDA_KEY` + `OPENAGENDA_AGENDA_UIDS` (événements), puis
   `docker compose up -d` pour recharger.

Budget mémoire : les `mem_limit` totalisent ~1,8 Go ; surveiller avec `docker stats` et
passer à 4 Go si les runs dbt deviennent plus lourds.

## Pistes

- Retards absolus TCL (heure réelle vs heure GTFS de la course) une fois le lien
  course temps réel ↔ trip GTFS vérifié sur les vraies données.
- Modéliser l'occupation temps réel des P+R (stockée brute en attendant de voir son format).
- Qualité de l'air (Atmo AURA) croisée avec le trafic.
- Tests de fraîcheur `dbt source freshness` intégrés aux asset checks Dagster.
- Partitionnement mensuel de `fct_velov_station_hourly` quand l'historique grossira.
