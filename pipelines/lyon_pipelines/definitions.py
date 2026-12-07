"""Point d'entrée Dagster : tout ce que l'UI et le daemon chargent.

Rythmes de collecte :
  TCL temps réel ......... toutes les 2 min (bus-tracker, + officiel si identifiants)
  Vélo'v ................. toutes les 5 min
  Météo + runs ........... toutes les 15 min
  dbt + catalogue ........ toutes les heures (à :05)
  Référentiels, archives,
  vie nocturne, purge .... chaque nuit à 4 h
"""

import dagster as dg
from dagster_dbt import DbtCliResource

from lyon_pipelines.assets import dbt, geo, meteo, nightlife, ops, tcl, tcl_realtime, velov
from lyon_pipelines.config import TIMEZONE, grandlyon_auth, openagenda_key
from lyon_pipelines.resources import HttpClientResource, PostgresResource

RUNNING = dg.DefaultScheduleStatus.RUNNING

all_assets = dg.load_assets_from_modules(
    [dbt, geo, meteo, nightlife, ops, tcl, tcl_realtime, velov]
)

# ── Jobs ─────────────────────────────────────────────────────────────────────
tcl_live_job = dg.define_asset_job(
    "tcl_live",
    selection=[tcl.tcl_alerts, tcl.tcl_passages, tcl.tcl_park_rides_live],
    tags={"category": "tcl"},
)
velov_job = dg.define_asset_job("velov_live", selection=[velov.velov_stations])
# Temps réel TCL sans compte (bus-tracker.fr) : toujours actif, sert de secours.
tcl_rt_job = dg.define_asset_job(
    "tcl_rt", selection=[tcl_realtime.tcl_realtime_feed], tags={"category": "tcl"}
)
weather_job = dg.define_asset_job(
    "weather_live", selection=[meteo.weather_forecast, ops.pipeline_runs]
)
marts_job = dg.define_asset_job(
    "marts_hourly",
    selection=dg.AssetSelection.assets(dbt.lyon_dbt_models)
    | dg.AssetSelection.assets(ops.dataset_catalog),
)

daily_selection = [
    tcl.tcl_stops,
    tcl.tcl_lines,
    tcl.tcl_park_rides,
    tcl.tcl_gtfs,  # officiel si compte, sinon source publique ODbL
    geo.geo_zones,
    meteo.weather_archive,
    nightlife.osm_nightlife,
    ops.purge_raw,
    ops.purge_dagster_runs,
]
if openagenda_key():
    daily_selection.append(nightlife.events_openagenda)
daily_job = dg.define_asset_job("daily_refresh", selection=daily_selection)

# ── Schedules (actifs dès le déploiement) ────────────────────────────────────
schedules = [
    dg.ScheduleDefinition(
        job=tcl_rt_job,
        cron_schedule="*/2 * * * *",
        execution_timezone=TIMEZONE,
        default_status=RUNNING,
    ),
    dg.ScheduleDefinition(
        job=velov_job,
        cron_schedule="*/5 * * * *",
        execution_timezone=TIMEZONE,
        default_status=RUNNING,
    ),
    dg.ScheduleDefinition(
        job=weather_job,
        cron_schedule="*/15 * * * *",
        execution_timezone=TIMEZONE,
        default_status=RUNNING,
    ),
    dg.ScheduleDefinition(
        job=marts_job,
        cron_schedule="5 * * * *",
        execution_timezone=TIMEZONE,
        default_status=RUNNING,
    ),
    dg.ScheduleDefinition(
        job=daily_job,
        cron_schedule="0 4 * * *",
        execution_timezone=TIMEZONE,
        default_status=RUNNING,
    ),
]
# Le temps réel TCL n'est planifié que si les identifiants sont configurés
# (sinon on aurait un run en échec toutes les 2 minutes).
if grandlyon_auth():
    schedules.append(
        dg.ScheduleDefinition(
            job=tcl_live_job,
            cron_schedule="*/2 * * * *",
            execution_timezone=TIMEZONE,
            default_status=RUNNING,
        )
    )

defs = dg.Definitions(
    assets=all_assets,
    jobs=[tcl_live_job, tcl_rt_job, velov_job, weather_job, marts_job, daily_job],
    schedules=schedules,
    resources={
        "postgres": PostgresResource(
            host=dg.EnvVar("POSTGRES_HOST"),
            port=dg.EnvVar.int("POSTGRES_PORT"),
            user=dg.EnvVar("POSTGRES_USER"),
            password=dg.EnvVar("POSTGRES_PASSWORD"),
            dbname=dg.EnvVar("POSTGRES_DB"),
        ),
        "http": HttpClientResource(),
        "dbt": DbtCliResource(project_dir=dbt.lyon_dbt_project),
    },
    executor=dg.in_process_executor,  # 1 seul processus par run : économe en RAM
)
