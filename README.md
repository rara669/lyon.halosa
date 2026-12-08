# Lyon Data

**A self-hosted data platform for the city of Lyon.** Public transport (TCL), Vélo'v bike
share, weather, air quality and nightlife are collected continuously from open data,
historised, tested, and published on [lyon-halosta.fr](https://lyon-halosta.fr): live, as
history, as cross-source analyses and as a browsable catalogue.

> A data-engineering portfolio project, fully self-hosted on a single VPS
> (Docker Compose, about 500 MB of RAM at rest).

![The live page: a departure board of the city's data, each row stamped with its reading time](docs/screenshot-live.png)

## Contents

- [Architecture](#architecture)
- [Data sources](#data-sources)
- [The website](#the-website)
- [Engineering highlights](#engineering-highlights)
- [Orchestration](#orchestration)
- [Repository layout](#repository-layout)
- [Running locally](#running-locally)
- [Backups and restore](#backups-and-restore)
- [Production](#production)
- [Roadmap](#roadmap)

## Architecture

```mermaid
flowchart LR
    subgraph Sources["Open data sources"]
        GL["data.grandlyon.com<br/>TCL · Vélo'v · territory"]
        OM["Open-Meteo<br/>weather · air quality"]
        BT["bus-tracker.fr<br/>GTFS-RT"]
        OSM["OpenStreetMap · OpenAgenda"]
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

Caddy terminates HTTPS in production: `lyon-halosta.fr` serves the website and
`dagster.lyon-halosta.fr` serves the Dagster UI behind a password.

| Layer | Tool | Role |
|---|---|---|
| Ingestion & orchestration | **Dagster** 1.13 (Python 3.13) | assets, schedules, lineage, observability |
| Storage | **PostgreSQL 17 + PostGIS** | bronze / silver / gold medallion, spatial joins |
| Transformation | **dbt** 1.11 | versioned SQL, incremental models, about 70 data-quality tests, documentation |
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

## The website

The site is in French. Every page opens with a departure board of its own readings, each row
stamped with the time it was collected, so a visitor sees at a glance that the data is live.

| Route | Content |
|---|---|
| `/` | Lyon right now: weather, Vélo'v, TCL punctuality, air quality and dbt test status; live map; disruptions; forecasts |
| `/tcl` | The TCL network: live status, disruptions grouped by cause, timetables and night service, punctuality by line |
| `/historique` | History per domain (weather, air, Vélo'v, TCL, events) with period filters |
| `/analyses` | Cross-source analyses: rain vs. bike use, weather vs. disruptions, the Vélo'v 1-hour forecast backtest, TCL delays by hour, nightlife by district |
| `/catalogue` | Every table and view, by medallion layer, with columns and descriptions |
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
- **The full TCL network (`/tcl`).** A map of about 800 lines (canvas rendering, shapes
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
- **dbt contracts.** Models read by the home page and the API (`live_*`) have fixed columns and
  types (`contract: enforced`): an incompatible change breaks CI, not the site.
- **Spatial joins.** PostGIS assigns stops, stations, bars and events to their district
  (`st_contains` on the official polygons, GiST indexes).
- **Reliability: knowing when it breaks.**
  - *Freshness*: thresholds are declared once in dbt (`freshness` in `_sources.yml`); Dagster
    reads them from the manifest and generates one asset check per raw table, evaluated every
    10 minutes by a checks-only job.
  - *Alerts*: Dagster sensors notify ntfy and/or Discord **once per state change** (failure,
    then recovery), not every 2 minutes.
  - *Backups*: nightly `pg_dump`, 7-day plus 4-Sunday rotation, off-site copy to S3, and an
    asset check that **actually restores** the fact tables into a throwaway database to
    compare row counts. A backup that has never been restored proves nothing.
- **End-to-end observability.** An `on-run-end` hook records every dbt model and test result
  (`ops.dbt_results`), Dagster exports its runs (`ops.pipeline_runs`), and an asset builds the
  catalogue (`ops.dataset_catalog`) from `information_schema` and the dbt manifest. The site
  displays them (`/sante`, `/catalogue`).
- **Frugal by design.** In-process executor, at most 2 concurrent runs, purging of Dagster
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
| `freshness_checks` | every 10 min | freshness asset checks for every source (dbt thresholds) |
| `air_quality` | hourly at :02 | air quality |
| `velov_facts` | hourly at :03 | Vélo'v facts, **today's partition** (and yesterday's at midnight) |
| `marts_hourly` | hourly at :05 | `dbt build` (models, contracts, tests) and the catalogue |
| `backup` | 03:30 | `pg_dump`, rotation, S3 copy, restore test |
| `daily_refresh` | 04:00 | TCL reference data, districts, OSM, OpenAgenda, weather archive, purges, dbt docs |

Sensors: `run_failure_alert`, `run_recovery_alert`, `check_failure_alert` (on by default).

## Repository layout

```
apps/web/            Next.js site (src/app: pages · src/lib: database access · src/components: board, charts, maps)
apps/web/e2e/        Playwright end-to-end tests (every page, every API route)
pipelines/
  lyon_pipelines/    Dagster assets (meteo, velov, tcl, geo, nightlife, dbt, ops), resources, schedules
  dbt/               models/staging, models/marts/{live,dimensions,facts,analyses}, macros, seeds, tests
  tests/             unit tests and Dagster definitions loading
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

- Website: http://localhost:3000 · Dagster: http://localhost:3001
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

End-to-end tests (against the local stack, or with `BASE_URL=https://lyon-halosta.fr`):

```bash
cd apps/web
npx playwright install chromium   # once
npm run test:e2e
```

To use a Chromium already installed on the machine instead, set
`PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium`.

## Backups and restore

Dumps live in the `backups` Docker volume (and on S3 when configured), each with a `.json`
file listing the row counts of key tables at dump time. The `backup` job runs at 03:30; its
`restore_test` check must be green in Dagster.

```bash
cd infra
docker compose exec dagster-daemon ls -lh /backups               # local backups
docker compose cp dagster-daemon:/backups/lyon-YYYYMMDD-HHMMSS.dump .
# Full restore (overwrites the database!):
docker compose stop dagster-daemon dagster-webserver web
docker compose exec -T postgres sh -c 'pg_restore --clean --if-exists --no-owner \
  -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < lyon-YYYYMMDD-HHMMSS.dump
docker compose start dagster-daemon dagster-webserver web
```

## Production

### Setting up the VPS

1. DNS: point `lyon-halosta.fr` and `dagster.lyon-halosta.fr` to the VPS.
2. `infra/.env`: real passwords and the Caddy hash for the Dagster UI
   (`docker run --rm caddy:2-alpine caddy hash-password -p '…'`).
3. `cd infra && docker compose --profile prod up -d --build`.
4. Optional: `GRANDLYON_USER` / `GRANDLYON_PASSWORD` (TCL real time) and
   `OPENAGENDA_KEY` + `OPENAGENDA_AGENDA_UIDS` (events), then `docker compose up -d` to reload.
5. Optional: alerts (`ALERT_NTFY_URL` / `ALERT_DISCORD_WEBHOOK_URL`) and off-site backup copies
   (`BACKUP_S3_*`); see `infra/.env.example`.

Memory budget: the `mem_limit` values add up to about 1.8 GB. Watch `docker stats` and move to
4 GB if dbt runs grow heavier.

### Continuous deployment

The CI `deploy` job runs on `master` once every other job is green. It connects over SSH,
fast-forwards (`git merge --ff-only`) to the tested commit, restarts the Compose stack and
checks `/api/health` in production. Configure once in GitHub (*Settings → Secrets and
variables → Actions*):

| Type | Name | Value |
|---|---|---|
| variable | `DEPLOY_ENABLED` | `true` |
| variable | `VPS_APP_DIR` | clone directory on the VPS (default `/opt/lyon`) |
| variable | `SITE_URL` | default `https://lyon-halosta.fr` |
| secret | `VPS_HOST` / `VPS_USER` | SSH host and user (member of the `docker` group) |
| secret | `VPS_SSH_KEY` | private key dedicated to deployment (`ssh-keygen -t ed25519`) |
| secret | `VPS_KNOWN_HOSTS` | output of `ssh-keyscan <VPS_HOST>` (no blind trust) |

Then create the `production` GitHub environment (it can require a manual approval).

## Roadmap

- Model real-time park-and-ride occupancy (stored raw until its format is confirmed).
- Measured air quality (Atmo AURA stations, API key) alongside the CAMS model.
- Enrich the Vélo'v forecast with forecast rain within the hour once history is long enough.
- Extend Dagster partitions to the other fact tables (TCL), and native PostgreSQL
  partitioning as history grows.
