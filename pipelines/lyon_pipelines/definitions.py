"""Point d'entrée Dagster : tout ce que l'UI et le daemon chargent.

Rythmes de collecte :
  TCL temps réel ......... toutes les 2 min (bus-tracker, + officiel si identifiants)
  Vélo'v ................. toutes les 5 min
  Météo + runs ........... toutes les 15 min
  Fraîcheur des sources .. toutes les 15 min (asset checks → alertes)
  Mix électrique RTE ..... toutes les 15 min (à :07, :22, :37, :52)
  Carburants Lyon ........ toutes les 30 min (à :11 et :41)
  Qualité de l'air ....... toutes les heures (à :02)
  Brent + taux BCE ....... à 17 h (après le fixing BCE de 16 h), rattrapage à 20 h et 8 h
  Faits Vélo'v ........... toutes les heures (à :03, partition du jour)
  dbt + catalogue ........ toutes les heures (à :05)
  dbt, modèles quotidiens  à 0 h 10 et 4 h 35 (GTFS, référentiels, tracés)
  Sauvegarde ............. chaque nuit à 3 h 30 (+ test de restauration)
  Référentiels, archives,
  vie nocturne, purge,
  doc dbt ................ chaque nuit à 4 h
"""

from datetime import timedelta
from zoneinfo import ZoneInfo

import dagster as dg
from dagster_dbt import DbtCliResource

from lyon_pipelines import alerts, checks
from lyon_pipelines.assets import (
    air,
    backup,
    dbt,
    docs,
    energy,
    geo,
    meteo,
    nightlife,
    ops,
    tcl,
    tcl_realtime,
    velov,
)
from lyon_pipelines.config import TIMEZONE, grandlyon_auth, openagenda_key
from lyon_pipelines.resources import HttpClientResource, PostgresResource

RUNNING = dg.DefaultScheduleStatus.RUNNING

all_assets = dg.load_assets_from_modules(
    [air, backup, dbt, docs, energy, geo, meteo, nightlife, ops, tcl, tcl_realtime, velov]
)
all_checks = [
    *checks.freshness_checks,
    *checks.quality_checks,
    *dg.load_asset_checks_from_modules([backup]),
]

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
air_job = dg.define_asset_job("air_quality", selection=[air.air_quality])
# Énergie à Lyon : mix électrique RTE (régional + national pour le CO2), carburants,
# et les séries de marché quotidiennes (Brent, EUR/USD).
power_mix_job = dg.define_asset_job(
    "power_mix_live",
    selection=[energy.eco2mix_regional, energy.eco2mix_national],
    tags={"category": "energie"},
)
fuel_prices_job = dg.define_asset_job(
    "fuel_prices_live", selection=[energy.fuel_prices_lyon], tags={"category": "energie"}
)
energy_markets_job = dg.define_asset_job(
    "energy_markets_daily",
    selection=[energy.brent_prices, energy.ecb_fx_rates],
    tags={"category": "energie"},
)
# Faits Vélo'v partitionnés par jour : un run = une journée (backfill possible).
velov_facts_job = dg.define_asset_job(
    "velov_facts",
    selection=dg.AssetSelection.assets(dbt.lyon_dbt_velov_facts),  # partitions déduites
)
marts_job = dg.define_asset_job(
    "marts_hourly",
    selection=dg.AssetSelection.assets(dbt.lyon_dbt_models)
    | dg.AssetSelection.assets(ops.dataset_catalog),
)
# Horaires GTFS, référentiels, tracés : leurs sources ne changent qu'une fois par jour.
marts_daily_job = dg.define_asset_job(
    "marts_daily", selection=dg.AssetSelection.assets(dbt.lyon_dbt_daily)
)
# Uniquement des checks : évalués même quand une collecte est arrêtée.
freshness_job = dg.define_asset_job(
    "freshness_checks",
    selection=dg.AssetSelection.checks(*checks.freshness_checks),
    description="Vérifie la fraîcheur de chaque source brute (seuils dbt).",
)
backup_job = dg.define_asset_job(
    "backup",
    selection=[backup.database_backup],  # + son check restore_test
    description="pg_dump, rotation, copie hors site et test de restauration.",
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
    docs.dbt_docs,
]
if openagenda_key():
    daily_selection.append(nightlife.events_openagenda)
daily_job = dg.define_asset_job("daily_refresh", selection=daily_selection)


# ── Schedules (actifs dès le déploiement) ────────────────────────────────────
def _every(job, cron: str | list[str]) -> dg.ScheduleDefinition:
    return dg.ScheduleDefinition(
        job=job, cron_schedule=cron, execution_timezone=TIMEZONE, default_status=RUNNING
    )


@dg.schedule(
    job=velov_facts_job,
    cron_schedule="3 * * * *",
    execution_timezone=TIMEZONE,
    default_status=RUNNING,
    description="Recalcule la partition du jour (et celle de la veille juste après minuit).",
)
def velov_facts_schedule(context: dg.ScheduleEvaluationContext):
    now = context.scheduled_execution_time.astimezone(ZoneInfo(TIMEZONE))
    days = [now.date()]
    if now.hour == 0:  # la dernière heure d'hier vient de se terminer
        days.insert(0, now.date() - timedelta(days=1))
    return [
        dg.RunRequest(run_key=f"{day}@{now:%Y-%m-%dT%H}", partition_key=day.isoformat())
        for day in days
    ]


schedules = [
    _every(tcl_rt_job, "*/2 * * * *"),
    _every(velov_job, "*/5 * * * *"),
    _every(freshness_job, "*/15 * * * *"),
    _every(weather_job, "*/15 * * * *"),
    _every(air_job, "2 * * * *"),
    # décalés des autres collectes (au plus 2 runs simultanés sur le VPS)
    _every(power_mix_job, "7,22,37,52 * * * *"),
    _every(fuel_prices_job, "11,41 * * * *"),
    # FRED refuse parfois une requête (403) : deux passages de rattrapage, sans effet
    # sur les données (les jours déjà chargés sont relus, pas dupliqués en gold).
    _every(energy_markets_job, "0 8,17,20 * * *"),
    velov_facts_schedule,
    _every(marts_job, "5 * * * *"),
    # après minuit (les jours de référence changent), puis après daily_refresh (4 h)
    _every(marts_daily_job, ["10 0 * * *", "35 4 * * *"]),
    _every(backup_job, "30 3 * * *"),
    _every(daily_job, "0 4 * * *"),
]
# Le temps réel TCL n'est planifié que si les identifiants sont configurés
# (sinon on aurait un run en échec toutes les 2 minutes).
if grandlyon_auth():
    schedules.append(_every(tcl_live_job, "*/2 * * * *"))

defs = dg.Definitions(
    assets=all_assets,
    asset_checks=all_checks,
    jobs=[
        tcl_live_job,
        tcl_rt_job,
        velov_job,
        weather_job,
        air_job,
        power_mix_job,
        fuel_prices_job,
        energy_markets_job,
        velov_facts_job,
        marts_job,
        marts_daily_job,
        freshness_job,
        backup_job,
        daily_job,
    ],
    schedules=schedules,
    sensors=alerts.sensors,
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
