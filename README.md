# Lyon Data

**A self-hosted data platform for the city of Lyon.** Public transport (TCL), Vélo'v bike
share, weather, air quality, nightlife and energy (the regional power mix, Lyon pump prices
against Brent crude) are collected continuously from open data, historised, tested, and
published on
[dashboard-lyon.halosta.fr](https://dashboard-lyon.halosta.fr): live, as history
and as cross-source analyses.

## In 60 seconds

| | |
|---|---|
| **What** | A system I built and run on my own: it collects the city of Lyon's public data every few minutes (buses and trams, bike share, weather, air quality, the regional power mix and fuel prices), checks it with 126 automatic data tests on every hourly run, stores it with its full history and turns it into live dashboards, analyses and a free public API. |
| **Why** | To show, on real data that changes every minute, the whole job of a data engineer: getting data in, cleaning it, proving it is right, keeping it running, and presenting it so anyone can use it. |
| **How it runs** | One rented Linux server (VPS) with Docker Compose. Dagster (Python) collects the data on schedules from every 2 minutes to daily, PostgreSQL stores it, dbt (SQL) refines and tests it, and a Next.js website reads it. Every change goes through automated tests (GitHub Actions) before it is deployed. Monitoring sends an alert when something breaks, and nightly backups are restored automatically to prove they work. |
| **Read more** | [Live site](https://dashboard-lyon.halosta.fr) (in French) · [English two-minute overview](https://dashboard-lyon.halosta.fr/en) · [Pipeline health](https://dashboard-lyon.halosta.fr/sante) · screenshots: [live page](docs/screenshot-live.png), [transport network](docs/screenshot-tcl.png) |

> A data-engineering portfolio project, fully self-hosted on a single VPS
> (Docker Compose, about 1.1 GB of RAM at rest, measured with `docker stats`; Dagster is most
> of it, and the `mem_limit` values cap the stack at about 1.8 GB for a 2 GB VPS).

![The live page: a departure board of the city's data, each row stamped with its reading time](docs/screenshot-live.png)

## Skills demonstrated

| Skill | Where to look in this repository |
|---|---|
| **Python** | Dagster assets per source in [`pipelines/lyon_pipelines/assets/`](pipelines/lyon_pipelines/assets/) (e.g. [`velov.py`](pipelines/lyon_pipelines/assets/velov.py), [`tcl_realtime.py`](pipelines/lyon_pipelines/assets/tcl_realtime.py)); GTFS timetable loader [`gtfs.py`](pipelines/lyon_pipelines/gtfs.py); HTTP client with retries [`resources/http.py`](pipelines/lyon_pipelines/resources/http.py); unit tests in [`pipelines/tests/`](pipelines/tests/) |
| **SQL** | dbt models in [`pipelines/dbt/models/`](pipelines/dbt/models/): window functions in [`mart_velov_forecast_accuracy.sql`](pipelines/dbt/models/marts/analyses/mart_velov_forecast_accuracy.sql), calendar logic in [`macros/gtfs_services.sql`](pipelines/dbt/macros/gtfs_services.sql), PostGIS spatial joins in [`dimensions/`](pipelines/dbt/models/marts/dimensions/) |
| **Data pipelines & orchestration** | Jobs, schedules and sensors in [`definitions.py`](pipelines/lyon_pipelines/definitions.py); dbt run from Dagster with daily partitions in [`assets/dbt.py`](pipelines/lyon_pipelines/assets/dbt.py); see [Orchestration](#orchestration) |
| **Data modelling** | Medallion layers: raw JSONB (bronze) → [`staging/`](pipelines/dbt/models/staging/) (silver) → [`marts/`](pipelines/dbt/models/marts/) `live`, `dimensions`, `facts`, `analyses` (gold); incremental fact tables in [`marts/facts/`](pipelines/dbt/models/marts/facts/) |
| **Data quality & testing** | 126 dbt data tests (see [Test suite](#test-suite)): generic tests declared in [`_staging.yml`](pipelines/dbt/models/staging/_staging.yml), [`_marts.yml`](pipelines/dbt/models/marts/_marts.yml) and [`_seeds.yml`](pipelines/dbt/seeds/_seeds.yml), plus enforced contracts and singular tests in [`pipelines/dbt/tests/`](pipelines/dbt/tests/) (e.g. the cross-source [`assert_tcl_rt_delay_matches_gtfs.sql`](pipelines/dbt/tests/assert_tcl_rt_delay_matches_gtfs.sql)); freshness checks generated from dbt in [`checks.py`](pipelines/lyon_pipelines/checks.py); Python unit tests in [`pipelines/tests/`](pipelines/tests/); end-to-end tests in [`apps/web/e2e/`](apps/web/e2e/) |
| **Dashboards & visualisation** | Next.js pages in [`apps/web/src/app/`](apps/web/src/app/); hand-built accessible SVG charts in [`components/charts/`](apps/web/src/components/charts/); live board in [`components/live/`](apps/web/src/components/live/); maps in [`components/map/`](apps/web/src/components/map/) |
| **Docker, Linux & CI/CD** | [`infra/docker-compose.yml`](infra/docker-compose.yml), [`infra/Caddyfile`](infra/Caddyfile) (automatic HTTPS); CI and SSH deployment in [`.github/workflows/ci.yml`](.github/workflows/ci.yml); see [Production](#production) |
| **Monitoring & reliability** | Alerts on state change in [`alerts.py`](pipelines/lyon_pipelines/alerts.py); restore-tested backups in [`assets/backup.py`](pipelines/lyon_pipelines/assets/backup.py); run and test history exported by [`assets/ops.py`](pipelines/lyon_pipelines/assets/ops.py) and shown on the [health page](https://dashboard-lyon.halosta.fr/sante) |

## Contents

- [Architecture](#architecture)
- [Data sources](#data-sources)
- [The website](#the-website)
- [Engineering highlights](#engineering-highlights)
- [Orchestration](#orchestration)
- [Repository layout](#repository-layout)
- [Running locally](#running-locally)
- [Test suite](#test-suite)
- [Backups and restore](#backups-and-restore)
- [Production](#production)
- [Energy in Lyon module](#energy-in-lyon-module)
- [Roadmap](#roadmap)

## Architecture

```mermaid
flowchart LR
    subgraph Sources["Open data sources"]
        GL["data.grandlyon.com<br/>TCL · Vélo'v · territory"]
        OM["Open-Meteo<br/>weather · air quality"]
        BT["bus-tracker.fr<br/>GTFS-RT"]
        OSM["OpenStreetMap · OpenAgenda"]
        EN["ODRE · data.economie.gouv.fr<br/>RTE éCO2mix · pump prices"]
        MK["FRED · ECB<br/>Brent · USD/EUR"]
    end

    subgraph Orchestration["Dagster"]
        A["Python assets<br/>schedules · sensors · checks"]
    end

    subgraph Storage["PostgreSQL 17 + PostGIS"]
        RAW["raw.* · bronze<br/>immutable JSONB"]
        STG["staging.* · silver<br/>typed dbt views"]
        MART["marts.* · gold<br/>live views, dimensions,<br/>facts, analyses"]
        OPS["ops.*<br/>catalogue, runs, test results"]
    end

    WEB["Next.js 16<br/>read-only role"]

    Sources --> A --> RAW --> STG --> MART
    A --> OPS
    MART --> WEB
    OPS --> WEB
```

Caddy terminates HTTPS in production: `dashboard-lyon.halosta.fr` serves the website and
`dagster.dashboard-lyon.halosta.fr` serves the Dagster UI behind a password.

| Layer | Tool | Role |
|---|---|---|
| Ingestion & orchestration | **Dagster** 1.13 (Python 3.13) | assets, schedules, lineage, observability |
| Storage | **PostgreSQL 17 + PostGIS** | bronze / silver / gold medallion, spatial joins |
| Transformation | **dbt** 1.11 | 91 versioned SQL models, incremental facts, 126 data tests, contracts, documentation |
| Presentation | **Next.js 16** (React 19, CSS Modules, Leaflet) | auto-refreshing live view, TCL network, accessible SVG charts |
| Infrastructure | **Docker Compose + Caddy** | one VPS, automatic HTTPS, GitHub Actions CI/CD |

## Data sources

| Category | Source | Frequency | Access |
|---|---|---|---|
| Vélo'v (≈ 460 stations) | data.grandlyon.com (WFS) | 5 min | open |
| Current weather and forecasts | Open-Meteo | 15 min | open (CC BY 4.0) |
| Weather history (ERA5 reanalysis) | Open-Meteo Archive | daily, self-backfilling over 1 year | open |
| Air quality (European index, PM, NO₂, O₃; CAMS model) | Open-Meteo Air Quality | 1 h | open (CC BY 4.0) |
| TCL: stops, every line's shape, park-and-ride sites | data.grandlyon.com (WFS) | daily | open |
| TCL: traffic alerts, next departures, park-and-ride occupancy | data.grandlyon.com (rdata) | 2 min | free account |
| TCL: delay of every trip, vehicle positions, alerts | [bus-tracker.fr](https://bus-tracker.fr) (GTFS-RT derived from SYTRAL's SIRI feed) | 2 min | open, **fallback** for the official feed |
| TCL: scheduled timetables (GTFS) | data.grandlyon.com, otherwise the public ODbL export on [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/horaires-theoriques-du-reseau-transports-en-commun-lyonnais) | daily, reloaded when it changes | open |
| Districts and municipalities | data.grandlyon.com (WFS) | daily | open |
| Bars, pubs, nightclubs | OpenStreetMap (Overpass, 3 mirrors) | daily | open (ODbL) |
| Events | OpenAgenda | daily | free API key |
| Regional power mix and national CO₂ rate (RTE éCO2mix) | ODRE (Opendatasoft) | 15 min | open (Licence Ouverte v2.0) |
| Pump prices of every station in the Métropole | data.economie.gouv.fr (instant feed v2) | 30 min | open (Licence Ouverte v2.0) |
| Brent crude, USD per barrel (EIA) | FRED | daily | public domain (EIA), FRED terms |
| USD/EUR reference rate | ECB Data Portal (SDMX) | daily | open, source cited |

In total, 28 raw tables are declared as dbt sources, each with its own freshness threshold.

## The website

The site is in French. Every page opens with a departure board of its own readings, each row
stamped with the time it was collected, so a visitor sees at a glance that the data is live.

| Route | Content |
|---|---|
| `/` | Lyon right now: weather, Vélo'v, TCL punctuality, air quality and dbt test status; live map; disruptions; forecasts |
| `/tcl` | The TCL network: live status, disruptions grouped by cause, timetables and night service, punctuality by line |
| `/energie` | Energy in Lyon: the regional power mix live, Lyon pump prices vs Brent, crude-to-pump pass-through |
| `/en` | The project in English, in two minutes: one track for everyone, one for engineers |
| `/historique` | History per domain (weather, air, Vélo'v, TCL, events) with period filters |
| `/analyses` | Cross-source analyses: rain vs. bike use, weather vs. disruptions, the Vélo'v 1-hour forecast backtest, TCL delays by hour, nightlife by district |
| `/sante` | Pipeline health: source freshness, Dagster job success, last dbt run |
| `/architecture` | How the platform works, its reliability guarantees and the public API |
| `/api` | Open JSON API, described by an OpenAPI 3.1 spec at `/api/openapi.json` |

The art direction, *Vieux-Lyon & Lumières*, is meant to read as Lyon at first sight: the board
is a Fête des Lumières night with figures in candle amber, the content sits on the rose of the
Vieux-Lyon Renaissance façades, and every page closes on a drawn silhouette of Fourvière and
the old town's roofs. Official TCL line colours are reproduced exactly.
[DESIGN.md](DESIGN.md) documents the design system and [PRODUCT.md](PRODUCT.md) the audience
and product principles.

![The TCL page: the network board, then network figures and disruptions](docs/screenshot-tcl.png)

## Engineering highlights

- **Immutable bronze layer in JSONB.** Every API response is stored as received
  (`raw.<source>`: `ingested_at`, `source_url`, `payload`). A format change at the source
  never breaks ingestion, and every transformation can be replayed without calling the APIs
  again.
- **Tolerant parsing.** The `util.try_local_ts` / `util.try_numeric` functions (created by a
  dbt hook) turn a malformed value into `NULL` instead of failing the view; dbt tests then
  report the problem.
- **Live without waiting for dbt.** The `marts.live_*` models are views over the *latest
  snapshot* (indexed `max(id)`), so the site shows data that is seconds old, not an hour old.
- **History that survives purging.** Fact tables (`fct_*`) are incremental (`delete+insert`,
  reprocessing the last hour) and protected by `full_refresh: false`; high-frequency raw data
  is purged (7 days for Vélo'v, 2 for TCL departures) without losing aggregated history.
- **Analyses without gross bias.** The effect of rain on Vélo'v is measured *at equal hour of
  day and day type* (`mart_velov_vs_weather`): it rains more often at night, when nobody
  rides, so a raw comparison would confuse the two.
- **The full TCL network (`/tcl`).** A map of every line the network publishes, about 800 codes: 159 regular lines (4 metro, 2 funicular, 7 tram, 146 bus) plus school circuits, interurban and works shuttles, each counted apart on the page (canvas rendering, shapes
  simplified by PostGIS: 2.8 MB → 0.5 MB compressed); scheduled service computed from the GTFS
  with the real calendar rules (`calendar` plus `calendar_dates` exceptions, times past 24:00);
  the night network; and measured punctuality: the delay each trip gains between its first
  prediction and its departure, and headway regularity (coefficient of variation). The GTFS
  loader is tested against a synthetic feed (`pipelines/tests/gtfs_fixture.py`).
- **Two real-time sources, one truth.** The official real-time feed (Grand Lyon account) and a
  public GTFS-RT feed are collected in parallel; hour by hour, dbt keeps the official source
  when it has readings and falls back otherwise (`int_tcl__alert_source_by_hour`,
  `live_tcl_alerts`). The site always states which source it shows.
- **A realistic GTFS.** Reference days (Tuesday, Friday, Saturday, Sunday) are picked among the
  next 4 occurrences as the one with the most trips, so a Tuesday is never described by
  8 December (Fête des Lumières) or 1 January; trips between midnight and 4 a.m. belong to the
  previous night (night network, metro until 2 a.m. at weekends).
- **A 1-hour Vélo'v forecast, honestly evaluated.** Current state plus the station's usual
  change (`mart_velov_station_profile`, `live_velov_forecast`, `/api/velov/forecast`). The
  `mart_velov_forecast_accuracy` backtest replays each day giving the model only the
  *previous* days (`rows between unbounded preceding and 1 preceding`) and compares it with the
  naive "same as now" method.
- **Verified absolute TCL delays.** Every real-time trip is matched to its GTFS trip (100 % of
  trips found, 99 % agreement to the minute between the GTFS-RT delay and "estimated time −
  scheduled time"). The `assert_tcl_rt_delay_matches_gtfs` test re-checks this on every run: it
  is a contract between two sources. `mart_tcl_delay_by_hour` shows when the network slips.
- **Special days.** A seed (`special_days.csv`: Fête des Lumières, public holidays) feeds
  `mart_special_days_hourly`, which compares each hour with the same weekday on neighbouring
  ordinary days (`/analyses/jours-speciaux`).
- **Dagster partitions.** Vélo'v facts are partitioned by day (`lyon_dbt_velov_facts`): Dagster
  passes the window to dbt (`--vars`), a backfill replays exactly the requested days, and the
  `delete+insert` strategy guarantees that a backfill beyond raw-data retention erases nothing.
- **No outage during dbt runs.** By default dbt-postgres swaps an object and drops the old one
  with `cascade`, taking every dependent view with it. Here views are replaced in place and
  tables read by views are refilled in one transaction
  ([`in_place_materializations.sql`](pipelines/dbt/macros/in_place_materializations.sql)); CI
  checks that a second build drops nothing.
- **dbt contracts.** Models read by the home page and the API (`live_*`) have fixed columns and
  types (`contract: enforced`): an incompatible change breaks CI, not the site.
- **Spatial joins.** PostGIS assigns stops, stations, bars and events to their district
  (`st_contains` on the official polygons, GiST indexes).
- **Reliability: knowing when it breaks.**
  - *Freshness*: thresholds are declared once in dbt (`freshness` in `_sources.yml`); Dagster
    reads them from the manifest and generates one asset check per raw table, evaluated every
    15 minutes by a checks-only job.
  - *Alerts*: Dagster sensors notify ntfy and/or Discord **once per state change** (failure,
    then recovery), not every 2 minutes.
  - *Backups*: nightly `pg_dump`, 7-day plus 4-Sunday rotation, off-site copy to S3, and an
    asset check that **actually restores** the fact tables into a throwaway database to
    compare row counts. A backup that has never been restored proves nothing.
- **End-to-end observability.** An `on-run-end` hook records every dbt model and test result
  (`ops.dbt_results`), Dagster exports its runs (`ops.pipeline_runs`), and an asset builds the
  catalogue (`ops.dataset_catalog`) from `information_schema` and the dbt manifest. The site
  displays them (`/sante`).
- **Frugal by design.** One shared Dagster code server, UI on demand, daily models kept out of
  the hourly run, PostgreSQL without JIT or parallel workers (single CPU). In-process executor, at most 2 concurrent runs, purging of Dagster
  runs and dbt artefacts, Next.js `standalone` output, PostgreSQL tuned for a small machine.
- **Security.** The site connects with a read-only role limited to `marts` and `ops`; no API
  key is stored in the database (source URLs are recorded without the key); the Dagster UI is
  password-protected.

**Deliberate choice: no scraping of Shotgun or Resident Advisor.** Shotgun protects its pages
against bots; the platform does not circumvent that kind of protection and relies on
OpenStreetMap and OpenAgenda for nightlife.

## Orchestration

| Dagster job | Schedule | Content |
|---|---|---|
| `tcl_live` | every 2 min | alerts and next departures (enabled only when credentials are set) |
| `velov_live` | every 5 min | Vélo'v snapshot |
| `weather_live` | every 15 min | weather, plus the export of Dagster runs |
| `tcl_rt` | every 2 min | bus-tracker GTFS-RT feed (delays, vehicles, alerts) |
| `freshness_checks` | every 15 min | freshness asset checks for every source (dbt thresholds) |
| `air_quality` | hourly at :02 | air quality |
| `velov_facts` | hourly at :03 | Vélo'v facts, **today's partition** (and yesterday's at midnight) |
| `marts_hourly` | hourly at :05 | `dbt build` (models, contracts, tests) and the catalogue |
| `marts_daily` | 00:10 and 04:35 | `dbt build` of the models tagged `quotidien` (GTFS timetables, reference data, line shapes), whose sources change once a day |
| `backup` | 03:30 | `pg_dump`, rotation, S3 copy, restore test |
| `daily_refresh` | 04:00 | TCL reference data, districts, OSM, OpenAgenda, weather archive, purges, dbt docs |
| `power_mix_live` | every 15 min (:07, :22, :37, :52) | RTE éCO2mix, regional and national |
| `fuel_prices_live` | every 30 min (:11, :41) | pump prices in the Métropole |
| `energy_markets_daily` | 17:00, retries at 20:00 and 08:00 | Brent and the ECB USD/EUR rate |

14 jobs in total; the energy jobs are offset from the others so that at most 2 runs overlap on
the VPS.

Sensors: `run_failure_alert`, `run_recovery_alert`, `check_failure_alert` (on by default).

## Repository layout

```
apps/web/            Next.js site (src/app: pages · src/lib: database access · src/components: board, charts, maps)
apps/web/e2e/        Playwright end-to-end tests (every page, every API route)
pipelines/
  lyon_pipelines/    Dagster assets (meteo, air, velov, tcl, tcl_realtime, geo, nightlife, energy, dbt, ops, backup, docs), resources, schedules
  dbt/               models/staging, models/marts/{live,dimensions,facts,analyses}, macros, seeds, tests
  tests/             unit tests (pytest) and Dagster definitions loading
infra/               docker-compose.yml, Caddyfile, PostgreSQL init
docs/                screenshots used in this README
.github/workflows/   CI: site lint and build, ruff + pytest + dbt build, Playwright e2e, deployment
DESIGN.md            design system (tokens, components, rules)
PRODUCT.md           audience, purpose and product principles
```

## Running locally

```bash
cd infra
cp .env.example .env              # change the passwords
docker compose up -d --build
```

- Website: http://localhost:3000. The Dagster UI is optional and off by default (it saves memory):
  `docker compose --profile ui up -d dagster-webserver` → http://localhost:3001
- New database: `docker compose exec dagster-code dbt build` creates every model once, in order.
- First run: in Dagster, *Materialize all* (or wait for the schedules) to load reference data
  and build the marts without waiting for the night.

Developing the website outside Docker (against the Compose database):

```bash
cd apps/web
echo 'DATABASE_URL=postgres://web_reader:<WEB_DB_PASSWORD>@localhost:5432/lyon' > .env.local
npm install && npm run dev
```

Developing the pipelines outside Docker (Python 3.12 or 3.13):

```bash
cd pipelines
python -m venv .venv && . .venv/bin/activate && pip install -e ".[dev]"
set -a && . ../infra/.env && set +a && export POSTGRES_HOST=localhost POSTGRES_PORT=5432
dagster dev          # regenerates the dbt manifest on start-up
pytest && ruff check .
```

End-to-end tests (against the local stack, or with `BASE_URL=https://dashboard-lyon.halosta.fr`):

```bash
cd apps/web
npx playwright install chromium   # once
npm run test:e2e
```

To use a Chromium already installed on the machine instead, set
`PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium`.

## Test suite

Counted on 12 December 2026. The site does not repeat these numbers: the home page, `/en`,
`/architecture` and [/sante](https://dashboard-lyon.halosta.fr/sante) read the dbt test count
of the last full run from the database.

| Suite | Count | How to run | Where |
|---|---|---|---|
| dbt data tests | 126 (on 91 models and 2 seeds) | `dbt build` (hourly in Dagster, and in CI) | `pipelines/dbt/models/**/_*.yml`, `pipelines/dbt/seeds/_seeds.yml`, `pipelines/dbt/tests/` |
| Python unit tests | 49 | `cd pipelines && pytest` | `pipelines/tests/` |
| TypeScript unit tests | 53 | `cd apps/web && npm test` | `apps/web/src/**/*.test.ts` |
| End-to-end tests (Playwright) | 25, each on desktop and mobile (50 runs) | `cd apps/web && npm run test:e2e` | `apps/web/e2e/` |

To recount the dbt tests:
`cd pipelines/dbt && dbt ls --resource-type test --quiet --output name | wc -l`.

## Backups and restore

Dumps live in the `backups` Docker volume (and on S3 when configured), each with a `.json`
file listing the row counts of key tables at dump time. The `backup` job runs at 03:30; its
`restore_test` check must be green in Dagster.

```bash
cd infra
docker compose exec dagster-code ls -lh /backups               # local backups
docker compose cp dagster-code:/backups/lyon-YYYYMMDD-HHMMSS.dump .
# Full restore (overwrites the database!):
docker compose stop dagster-daemon dagster-code web
docker compose exec -T postgres sh -c 'pg_restore --clean --if-exists --no-owner \
  -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < lyon-YYYYMMDD-HHMMSS.dump
docker compose start dagster-code dagster-daemon web
```

## Production

### Setting up the VPS

1. DNS: point `dashboard-lyon.halosta.fr` and `dagster.dashboard-lyon.halosta.fr` to the VPS.
2. `infra/.env`: `DOMAIN=dashboard-lyon.halosta.fr`, real passwords and the Caddy hash for the Dagster UI
   (`docker run --rm caddy:2-alpine caddy hash-password -p '…'`).
3. `cd infra && docker compose --profile prod up -d --build`.
4. Optional: `GRANDLYON_USER` / `GRANDLYON_PASSWORD` (TCL real time) and
   `OPENAGENDA_KEY` + `OPENAGENDA_AGENDA_UIDS` (events), then `docker compose up -d` to reload.
5. Optional: alerts (`ALERT_NTFY_URL` / `ALERT_DISCORD_WEBHOOK_URL`) and off-site backup copies
   (`BACKUP_S3_*`); see `infra/.env.example`.

Memory budget: the `mem_limit` values add up to about 1.8 GB. Watch `docker stats` and move to
4 GB if dbt runs grow heavier.

### Continuous deployment

The CI `deploy` job runs only on a version tag (`git tag -a v1.2.3 -m "…" && git push origin v1.2.3`)
whose commit is on `master`, once every other job is green. It connects over SSH, checks out the
tag, rebuilds the website and Dagster, builds every dbt model once, and checks `/api/health` in production. Caddy is left
alone: after changing `infra/Caddyfile`, restart it by hand. Configure once in GitHub (*Settings → Secrets and
variables → Actions*):

| Type | Name | Value |
|---|---|---|
| variable | `DEPLOY_ENABLED` | `true` |
| variable | `VPS_APP_DIR` | clone directory on the VPS (default `/var/www/dashboard-lyon.halosta.fr`) |
| variable | `SITE_URL` | `https://dashboard-lyon.halosta.fr` |
| secret | `VPS_HOST` / `VPS_USER` | SSH host and user (member of the `docker` group) |
| secret | `VPS_SSH_KEY` | private key dedicated to deployment (`ssh-keygen -t ed25519`) |
| secret | `VPS_KNOWN_HOSTS` | output of `ssh-keyscan <VPS_HOST>` (no blind trust) |

Then create the `production` GitHub environment (it can require a manual approval).

### Uptime monitoring

`.github/workflows/uptime.yml` probes the home page and `/api/health` every 30 minutes from
GitHub's runners (5 attempts, 30 s apart, so a deployment restart does not alert). A failed run
makes GitHub email the repository owner. Enable it with the repository variable
`UPTIME_ENABLED=true`; it uses the same `SITE_URL` variable as the deployment.

## Energy in Lyon module

`/energie` answers two Lyon questions with the same bronze → silver → gold chain:

1. **Where does the region's electricity come from right now, and how carbon-intensive is it?**
   RTE éCO2mix for Auvergne-Rhône-Alpes (Bugey nuclear, Rhône hydro), every 15 minutes.
2. **What does a fill-up cost in the Métropole, and how much of it is crude oil?**
   Official pump prices from every Lyon station (every 30 minutes) against daily Brent
   (EIA via FRED), converted to €/litre with the ECB USD/EUR reference rate.

Engineering points:

- **Five heterogeneous sources** (Opendatasoft JSON, SDMX CSV, FRED CSV), each with pure,
  fixture-tested parsers (`pipelines/lyon_pipelines/energy.py`, `pipelines/tests/test_energy.py`).
- **Stale prices are excluded, not averaged in.** Each station publishes its own update time;
  the live view and today's daily figures drop prices that are too old, so they agree.
- **Pass-through, honestly.** Weekly changes in Brent €/L vs the Lyon median pump price at
  0–3 week lags, and rising vs falling slopes ("rockets and feathers"). The page shows
  "pas encore assez d'historique" until 12 weekly pairs exist rather than a fragile number.
- **Domain tests.** Plausible price ranges, positive FX, unique station × fuel × update time,
  and a balance check (production ≈ consumption + exchanges) on the power mix.

Details: [docs/energy-module.md](docs/energy-module.md). API: `/api/energy/power`,
`/api/energy/fuel` (OpenAPI).

## Roadmap

- Model real-time park-and-ride occupancy (stored raw until its format is confirmed).
- Measured air quality (Atmo AURA stations, API key) alongside the CAMS model.
- Enrich the Vélo'v forecast with forecast rain within the hour once history is long enough.
- Extend Dagster partitions to the other fact tables (TCL), and native PostgreSQL
  partitioning as history grows.
