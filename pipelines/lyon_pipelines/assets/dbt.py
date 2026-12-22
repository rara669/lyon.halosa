"""Modèles dbt exposés comme assets Dagster.

Chaque modèle dbt devient un asset : l'UI Dagster montre le lignage complet
API → raw → staging → marts. Les tests dbt tournent dans le même `dbt build` et font
échouer le job, mais ne sont pas déclarés un par un comme asset checks : cela écrivait
~250 événements par run horaire dans la base Dagster (plus de 15 s avant même de
démarrer). Leur détail est dans ops.dbt_results → page /sante.
Les sources dbt `raw.<table>` ont la même clé que nos assets Python
(["raw", "<table>"]), ce qui relie automatiquement les deux mondes.

Trois définitions :
  - lyon_dbt_models      : tous les autres modèles, `dbt build` classique (toutes les heures) ;
  - lyon_dbt_daily       : modèles tagués `quotidien` (horaires GTFS, référentiels, tracés).
    Leurs sources changent une fois par jour, et ils coûtaient les deux tiers du run horaire ;
  - lyon_dbt_velov_facts : les faits Vélo'v, PARTITIONNÉS PAR JOUR. Dagster sait
    quels jours sont calculés, et un backfill (UI → Materialize → plage de dates)
    rejoue exactement les jours voulus en passant la fenêtre à dbt (--vars).
"""

import json
from collections.abc import Mapping
from typing import Any

import dagster as dg
from dagster_dbt import (
    DagsterDbtTranslator,
    DagsterDbtTranslatorSettings,
    DbtCliResource,
    DbtProject,
    dbt_assets,
)

from lyon_pipelines.config import DBT_PROJECT_DIR, TIMEZONE

lyon_dbt_project = DbtProject(project_dir=DBT_PROJECT_DIR)
# En local (`dagster dev`), régénère le manifest dbt à chaque démarrage.
# En prod, il est généré au build de l'image Docker (`dbt parse`).
lyon_dbt_project.prepare_if_dev()


class LyonDbtTranslator(DagsterDbtTranslator):
    """Range les modèles par couche (dbt_staging / dbt_marts) dans l'UI Dagster."""

    def get_asset_spec(
        self, manifest: Mapping[str, Any], unique_id: str, project: DbtProject | None
    ) -> dg.AssetSpec:
        spec = super().get_asset_spec(manifest, unique_id, project)
        props = self.get_resource_props(manifest, unique_id)
        if props["resource_type"] in ("model", "seed"):
            layer = props.get("config", {}).get("schema") or "staging"
            return spec.replace_attributes(group_name=f"dbt_{layer}")
        return spec


TRANSLATOR = LyonDbtTranslator(settings=DagsterDbtTranslatorSettings(enable_asset_checks=False))

# Faits Vélo'v : partition = un jour (heure de Lyon). Le brut Vélo'v est gardé
# 7 jours : au-delà, rejouer une partition ne recalcule rien (et n'efface rien).
VELOV_FACTS = "fct_velov_station_hourly fct_velov_network_hourly"
velov_daily_partitions = dg.DailyPartitionsDefinition(
    start_date="2026-12-01",
    timezone=TIMEZONE,
    end_offset=1,  # la partition du jour existe déjà : on la remplit heure par heure
)

DAILY = "tag:quotidien"


@dbt_assets(
    manifest=lyon_dbt_project.manifest_path,
    project=lyon_dbt_project,
    exclude=f"{VELOV_FACTS} {DAILY}",
    dagster_dbt_translator=TRANSLATOR,
)
def lyon_dbt_models(context: dg.AssetExecutionContext, dbt: DbtCliResource):
    yield from dbt.cli(["build"], context=context).stream()


@dbt_assets(
    manifest=lyon_dbt_project.manifest_path,
    project=lyon_dbt_project,
    select=DAILY,
    name="lyon_dbt_daily",
    dagster_dbt_translator=TRANSLATOR,
)
def lyon_dbt_daily(context: dg.AssetExecutionContext, dbt: DbtCliResource):
    yield from dbt.cli(["build"], context=context).stream()


@dbt_assets(
    manifest=lyon_dbt_project.manifest_path,
    project=lyon_dbt_project,
    select=VELOV_FACTS,
    partitions_def=velov_daily_partitions,
    name="lyon_dbt_velov_facts",
    dagster_dbt_translator=TRANSLATOR,
)
def lyon_dbt_velov_facts(context: dg.AssetExecutionContext, dbt: DbtCliResource):
    window = context.partition_time_window
    dbt_vars = {"min_ts": window.start.isoformat(), "max_ts": window.end.isoformat()}
    context.log.info(f"Fenêtre traitée : {dbt_vars['min_ts']} → {dbt_vars['max_ts']}")
    yield from dbt.cli(["build", "--vars", json.dumps(dbt_vars)], context=context).stream()
