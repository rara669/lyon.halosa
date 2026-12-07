"""Modèles dbt exposés comme assets Dagster.

Chaque modèle dbt devient un asset, et chaque test dbt un "asset check" :
l'UI Dagster montre donc le lignage complet API → raw → staging → marts.
Les sources dbt `raw.<table>` ont la même clé que nos assets Python
(["raw", "<table>"]), ce qui relie automatiquement les deux mondes.
"""

from collections.abc import Mapping
from typing import Any

import dagster as dg
from dagster_dbt import DagsterDbtTranslator, DbtCliResource, DbtProject, dbt_assets

from lyon_pipelines.config import DBT_PROJECT_DIR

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


@dbt_assets(
    manifest=lyon_dbt_project.manifest_path,
    project=lyon_dbt_project,
    dagster_dbt_translator=LyonDbtTranslator(),
)
def lyon_dbt_models(context: dg.AssetExecutionContext, dbt: DbtCliResource):
    yield from dbt.cli(["build"], context=context).stream()
