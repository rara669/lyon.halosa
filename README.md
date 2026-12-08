# Lyon Data

**Plateforme de données sur Lyon** — transports TCL, Vélo'v, météo, qualité de l'air et vie nocturne,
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
 Open-Meteo (+ air) ─┤     + schedules                             analyses (dbt, testées)      /analyses
 OpenStreetMap      ─┤     + dagster-dbt                ops.*      catalogue, runs, tests       /catalogue
 OpenAgenda         ─┘                                                                          /sante
                                                                                                /architecture · /api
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
| Qualité de l'air (indice européen, PM, NO₂, O₃ — modèle CAMS) | Open-Meteo Air Quality | 1 h | libre (CC BY 4.0) |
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
- **Prévision Vélo'v à 1 h, évaluée honnêtement.** Situation actuelle + variation habituelle
  de la station (`mart_velov_station_profile`, `live_velov_forecast`, `/api/velov/forecast`).
  Le backtest `mart_velov_forecast_accuracy` rejoue chaque jour en ne donnant au modèle que les
  jours *précédents* (fenêtre `rows between unbounded preceding and 1 preceding`) et le compare
  à la méthode naïve « comme maintenant ».
- **Retards absolus TCL vérifiés.** Le lien course temps réel ↔ course GTFS est vérifié (100 %
  des courses retrouvées, 99 % d'accord à la minute entre le retard GTFS-RT et « heure estimée −
  horaire GTFS »). Le test `assert_tcl_rt_delay_matches_gtfs` le revérifie à chaque run :
  c'est un contrat entre deux sources. `mart_tcl_delay_by_hour` montre quand le réseau dérape.
- **Jours particuliers.** Un seed (`special_days.csv` : Fête des Lumières, jours fériés)
  alimente `mart_special_days_hourly`, qui compare chaque heure au même jour de la semaine sur
  les jours ordinaires voisins (`/analyses/jours-speciaux`).
- **Partitions Dagster.** Les faits Vélo'v sont partitionnés par jour (`lyon_dbt_velov_facts`) :
  Dagster passe la fenêtre à dbt (`--vars`), un backfill rejoue exactement les jours voulus, et
  la stratégie `delete+insert` garantit qu'un backfill au-delà de la rétention du brut n'efface rien.
- **Contrats dbt.** Les modèles lus par la page d'accueil et l'API (`live_*`) ont des colonnes
  et types figés (`contract: enforced`) : un changement incompatible casse la CI, pas le site.
- **Spatial.** PostGIS rattache arrêts, stations, bars et événements à leur quartier
  (`st_contains` sur les polygones officiels, index GiST).
- **Fiabilité : on sait quand ça casse.**
  - *Fraîcheur* : les seuils sont déclarés une seule fois dans dbt (`freshness` dans
    `_sources.yml`) ; Dagster les lit dans le manifest et génère un asset check par table brute,
    évalué toutes les 10 min par un job qui ne contient que des checks.
  - *Alertes* : sensors Dagster → ntfy et/ou Discord, **une alerte par changement d'état** (passage
    en échec, puis retour au vert), pas une toutes les 2 minutes.
  - *Sauvegardes* : `pg_dump` chaque nuit, rotation 7 jours + 4 dimanches, copie hors site S3,
    et un asset check **restaure réellement** les tables de faits dans une base jetable pour
    comparer les volumes. Une sauvegarde jamais restaurée ne prouve rien.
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
| `tcl_rt` | 2 min | flux GTFS-RT bus-tracker (retards, véhicules, alertes) |
| `freshness_checks` | 10 min | asset checks de fraîcheur de chaque source (seuils dbt) |
| `air_quality` | chaque heure à :02 | qualité de l'air |
| `velov_facts` | chaque heure à :03 | faits Vélo'v, **partition du jour** (et de la veille à minuit) |
| `marts_hourly` | chaque heure à :05 | `dbt build` (modèles + contrats + tests) + catalogue |
| `backup` | 3 h 30 | `pg_dump`, rotation, copie S3, test de restauration |
| `daily_refresh` | 4 h | référentiels TCL, quartiers, OSM, OpenAgenda, archive météo, purges, doc dbt |

Sensors : `run_failure_alert`, `run_recovery_alert`, `check_failure_alert` (actifs par défaut).

## Structure

```
apps/web/            site Next.js (src/app : pages ; src/lib : accès BDD ; src/components : graphiques, cartes)
pipelines/
  lyon_pipelines/    assets Dagster (meteo, velov, tcl, geo, nightlife, dbt, ops), resources, schedules
  dbt/               models/staging, models/marts/{live,dimensions,facts,analyses}, macros, seeds, tests
  tests/             tests unitaires + chargement des définitions Dagster
apps/web/e2e/        tests de bout en bout Playwright (chaque page, chaque route d'API)
infra/               docker-compose.yml, Caddyfile, init PostgreSQL
.github/workflows/   CI : lint + build du site, ruff + pytest + dbt build, e2e Playwright, déploiement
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

Tests de bout en bout (contre la stack locale, ou `BASE_URL=https://lyon-halosta.fr`) :

```bash
cd apps/web
npx playwright install chromium   # une fois
npm run test:e2e
```

## Sauvegardes et restauration

Les dumps sont dans le volume Docker `backups` (et sur S3 si configuré), avec un `.json` qui
liste les volumes des tables clés au moment du dump. Le job `backup` tourne à 3 h 30 ; son check
`restore_test` doit être vert dans Dagster.

```bash
cd infra
docker compose exec dagster-daemon ls -lh /backups               # sauvegardes locales
docker compose cp dagster-daemon:/backups/lyon-AAAAMMJJ-HHMMSS.dump .
# Restauration complète (écrase la base !) :
docker compose stop dagster-daemon dagster-webserver web
docker compose exec -T postgres sh -c 'pg_restore --clean --if-exists --no-owner \
  -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < lyon-AAAAMMJJ-HHMMSS.dump
docker compose start dagster-daemon dagster-webserver web
```

## Production (VPS)

1. DNS : `lyon-halosta.fr` et `dagster.lyon-halosta.fr` → IP du VPS.
2. `infra/.env` : vrais mots de passe, hash Caddy pour l'UI Dagster
   (`docker run --rm caddy:2-alpine caddy hash-password -p '…'`).
3. `cd infra && docker compose --profile prod up -d --build`.
4. Optionnel : `GRANDLYON_USER` / `GRANDLYON_PASSWORD` (TCL temps réel),
   `OPENAGENDA_KEY` + `OPENAGENDA_AGENDA_UIDS` (événements), puis
   `docker compose up -d` pour recharger.

5. Optionnel : alertes (`ALERT_NTFY_URL` / `ALERT_DISCORD_WEBHOOK_URL`) et copie hors site
   des sauvegardes (`BACKUP_S3_*`), voir `infra/.env.example`.

### Déploiement continu

Le job `deploy` de la CI se lance sur `master` quand tous les autres jobs sont verts. Il se
connecte en SSH, fait `git merge --ff-only` du commit testé, relance le compose et vérifie
`/api/health` en production. À configurer une fois dans GitHub (*Settings → Secrets and
variables → Actions*) :

| Type | Nom | Valeur |
|---|---|---|
| variable | `DEPLOY_ENABLED` | `true` |
| variable | `VPS_APP_DIR` | dossier du clone sur le VPS (défaut `/opt/lyon`) |
| variable | `SITE_URL` | défaut `https://lyon-halosta.fr` |
| secret | `VPS_HOST` / `VPS_USER` | adresse et utilisateur SSH (membre du groupe `docker`) |
| secret | `VPS_SSH_KEY` | clé privée dédiée au déploiement (`ssh-keygen -t ed25519`) |
| secret | `VPS_KNOWN_HOSTS` | sortie de `ssh-keyscan <VPS_HOST>` (pas de confiance aveugle) |

Et créer l'environnement GitHub `production` (on peut y exiger une validation manuelle).

Budget mémoire : les `mem_limit` totalisent ~1,8 Go ; surveiller avec `docker stats` et
passer à 4 Go si les runs dbt deviennent plus lourds.

## Pistes

- Modéliser l'occupation temps réel des P+R (stockée brute en attendant de voir son format).
- Qualité de l'air mesurée (stations Atmo AURA, clé d'API) en complément du modèle CAMS.
- Prévision Vélo'v enrichie par la météo prévue (pluie dans l'heure) une fois l'historique suffisant.
- Partitions Dagster étendues aux autres faits (TCL) et partitionnement PostgreSQL natif quand
  l'historique grossira.
