"""Observabilité et maintenance de la plateforme.

- ops/dataset_catalog : une ligne par table/vue (couche, catégorie, colonnes,
  volumétrie, fraîcheur, description dbt) → page /sante et chiffres du site.
- ops/pipeline_runs   : derniers runs Dagster → page /sante.
- ops/purge_raw       : rétention des données brutes (le VPS a un petit disque).
- ops/purge_dagster_runs : purge de l'historique des runs Dagster (> 3 jours).
"""

import json
import shutil
import time
from datetime import UTC, datetime, timedelta

import dagster as dg
from psycopg import sql
from psycopg.types.json import Jsonb

from lyon_pipelines.assets.dbt import lyon_dbt_models, lyon_dbt_project
from lyon_pipelines.resources import PostgresResource

LAYERS = {"raw": "bronze", "staging": "silver", "marts": "gold", "ops": "ops"}

# Rétention des tables brutes : ("days", n) = garder n jours ;
# ("snapshots", n) = garder les n dernières réponses par URL source (référentiels).
# Les tables raw.gtfs_* sont remplacées à chaque chargement : pas de purge.
RAW_RETENTION: dict[str, tuple[str, int]] = {
    "velov_stations": ("days", 7),
    "tcl_passages": ("days", 2),
    "tcl_alerts": ("days", 30),
    "tcl_park_rides_live": ("days", 7),
    "tcl_rt_trip_updates": ("days", 3),
    "tcl_rt_vehicles": ("days", 1),
    "tcl_rt_alerts": ("days", 14),
    "weather_forecast": ("days", 30),
    "air_quality": ("days", 30),
    "events_openagenda": ("days", 30),
    "eco2mix_regional": ("days", 14),
    "eco2mix_national": ("days", 14),
    # chaque changement de prix est historisé dans fct_fuel_price_observations
    "fuel_prices_lyon": ("days", 7),
    "tcl_stops": ("snapshots", 2),
    "tcl_lines": ("snapshots", 2),
    "tcl_park_rides": ("snapshots", 2),
    "geo_zones": ("snapshots", 2),
    "osm_nightlife": ("snapshots", 3),
    # weather_archive, brent_prices, ecb_fx_rates : conservés intégralement (petits,
    # et précieux pour les analyses).
}


# Catégorie des tables brutes que dbt ne déclare pas (ex. raw.gtfs_agency,
# raw.gtfs_frequencies : chargées par le loader GTFS mais lues par aucun modèle),
# déduite du préfixe. Sans cela, elles tombaient dans « plateforme ».
RAW_PREFIX_CATEGORIES: dict[str, str] = {
    "tcl_": "tcl",
    "velov_": "velov",
    "weather_": "meteo",
    "air_": "air",
    "geo_": "geo",
}


def catalog_category(schema: str, name: str, dbt_category: str | None) -> str:
    """Catégorie d'une table du catalogue : dbt d'abord, sinon déduite du nom."""
    if name.startswith("gtfs_"):
        # tout le GTFS est du TCL : raw.gtfs_* (déclarées ou non) et ops.gtfs_feed
        return "tcl"
    if dbt_category:
        return dbt_category
    if schema == "raw":
        for prefix, category in RAW_PREFIX_CATEGORIES.items():
            if name.startswith(prefix):
                return category
    return "plateforme"


def _dbt_docs() -> dict[tuple[str, str], dict]:
    """Descriptions et catégories issues du manifest dbt, indexées par (schéma, table)."""
    manifest_path = lyon_dbt_project.manifest_path
    if not manifest_path.exists():
        return {}
    manifest = json.loads(manifest_path.read_text())
    docs: dict[tuple[str, str], dict] = {}
    for node in [*manifest["nodes"].values(), *manifest["sources"].values()]:
        if node["resource_type"] not in ("model", "source", "seed"):
            continue
        name = node.get("alias") or node.get("identifier") or node["name"]
        meta = {**(node.get("meta") or {}), **(node.get("config", {}).get("meta") or {})}
        docs[(node["schema"], name)] = {
            "description": node.get("description") or None,
            "category": meta.get("category"),
            "columns": {c: v.get("description") for c, v in node.get("columns", {}).items()},
        }
    return docs


@dg.asset(
    key=["ops", "dataset_catalog"],
    group_name="ops",
    kinds={"python", "postgres"},
    deps=[lyon_dbt_models],
    description="Catalogue des jeux de données (schéma, volumétrie, fraîcheur, documentation).",
)
def dataset_catalog(postgres: PostgresResource) -> dg.MaterializeResult:
    docs = _dbt_docs()
    entries = []
    with postgres.connect() as conn:
        tables = conn.execute(
            """
            SELECT t.table_schema, t.table_name, t.table_type,
                   pg_total_relation_size(format('%%I.%%I', t.table_schema, t.table_name)) AS bytes
            FROM information_schema.tables t
            WHERE t.table_schema = ANY(%s)
            ORDER BY 1, 2
            """,
            (list(LAYERS),),
        ).fetchall()
        for schema, name, table_type, size_bytes in tables:
            columns = conn.execute(
                """
                SELECT column_name, data_type FROM information_schema.columns
                WHERE table_schema = %s AND table_name = %s ORDER BY ordinal_position
                """,
                (schema, name),
            ).fetchall()
            ident = sql.Identifier(schema, name)
            row_count, last_loaded = None, None
            # Les vues de staging "dépivotent" tout le brut : trop coûteux à compter.
            if table_type == "BASE TABLE" or schema == "marts":
                row_count = conn.execute(
                    sql.SQL("SELECT count(*) FROM {}").format(ident)
                ).fetchone()[0]
            column_names = {c for c, _ in columns}
            if schema == "raw" and "ingested_at" in column_names:
                last_loaded = conn.execute(
                    sql.SQL("SELECT max(ingested_at) FROM {}").format(ident)
                ).fetchone()[0]
            elif schema == "raw" and name.startswith("gtfs_") and name != "gtfs_feed_info":
                # tables GTFS relationnelles : date du dernier chargement du flux
                last_loaded = conn.execute(
                    "SELECT max(loaded_at) FROM raw.gtfs_feed_info"
                ).fetchone()[0]
            doc = docs.get((schema, name), {})
            entries.append(
                {
                    "schema_name": schema,
                    "table_name": name,
                    "layer": LAYERS[schema],
                    "category": catalog_category(schema, name, doc.get("category")),
                    "object_type": "vue" if table_type == "VIEW" else "table",
                    "description": doc.get("description"),
                    "columns": [
                        {"name": c, "type": t, "description": doc.get("columns", {}).get(c)}
                        for c, t in columns
                    ],
                    "row_count": row_count,
                    "size_bytes": size_bytes,
                    "last_loaded_at": last_loaded,
                }
            )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS ops.dataset_catalog (
                schema_name text, table_name text, layer text, category text,
                object_type text, description text, columns jsonb,
                row_count bigint, size_bytes bigint, last_loaded_at timestamptz,
                refreshed_at timestamptz DEFAULT now(),
                PRIMARY KEY (schema_name, table_name)
            )
            """
        )
        # Remplacement complet dans une transaction : le site ne voit jamais une table vide.
        conn.execute("DELETE FROM ops.dataset_catalog")
        with conn.cursor() as cur:
            cur.executemany(
                """
                INSERT INTO ops.dataset_catalog (schema_name, table_name, layer, category,
                    object_type, description, columns, row_count, size_bytes, last_loaded_at)
                VALUES (%(schema_name)s, %(table_name)s, %(layer)s, %(category)s,
                    %(object_type)s, %(description)s, %(columns)s, %(row_count)s,
                    %(size_bytes)s, %(last_loaded_at)s)
                """,
                [{**e, "columns": Jsonb(e["columns"])} for e in entries],
            )
    total = sum(e["size_bytes"] or 0 for e in entries)
    return dg.MaterializeResult(
        metadata={"datasets": len(entries), "total_size_mb": round(total / 1e6, 1)}
    )


@dg.asset(
    key=["ops", "pipeline_runs"],
    group_name="ops",
    kinds={"python", "postgres"},
    description="Les 300 derniers runs Dagster (statut, durée) pour la page santé.",
)
def pipeline_runs(context: dg.AssetExecutionContext, postgres: PostgresResource):
    records = context.instance.get_run_records(limit=300)
    rows = []
    for rec in records:
        run = rec.dagster_run
        start, end = rec.start_time, rec.end_time
        rows.append(
            (
                run.run_id,
                run.job_name,
                run.status.value,
                run.tags.get("dagster/schedule_name"),
                datetime.fromtimestamp(start, UTC) if start else None,
                datetime.fromtimestamp(end, UTC) if end else None,
                round(end - start, 1) if start and end else None,
            )
        )
    with postgres.connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS ops.pipeline_runs (
                run_id text PRIMARY KEY, job_name text, status text, schedule_name text,
                started_at timestamptz, ended_at timestamptz, duration_s numeric,
                refreshed_at timestamptz DEFAULT now()
            )
            """
        )
        conn.execute("DELETE FROM ops.pipeline_runs")
        with conn.cursor() as cur:
            cur.executemany(
                """
                INSERT INTO ops.pipeline_runs
                    (run_id, job_name, status, schedule_name, started_at, ended_at, duration_s)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                rows,
            )
    return dg.MaterializeResult(metadata={"runs": len(rows)})


@dg.asset(
    key=["ops", "purge_raw"],
    group_name="ops",
    kinds={"python", "postgres"},
    description="Applique la politique de rétention sur les tables brutes (raw.*).",
)
def purge_raw(context: dg.AssetExecutionContext, postgres: PostgresResource):
    deleted = {}
    with postgres.connect() as conn:
        existing = {
            r[0]
            for r in conn.execute(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'raw'"
            )
        }
        for table, (mode, n) in RAW_RETENTION.items():
            if table not in existing:
                continue
            ident = sql.Identifier("raw", table)
            if mode == "days":
                query = sql.SQL(
                    "DELETE FROM {t} WHERE ingested_at < now() - make_interval(days => %s)"
                )
            else:
                query = sql.SQL(
                    """
                    DELETE FROM {t} WHERE id IN (
                        SELECT id FROM (
                            SELECT id, row_number() OVER (
                                PARTITION BY source_url ORDER BY ingested_at DESC) AS rn
                            FROM {t}
                        ) ranked WHERE rn > %s
                    )
                    """
                )
            deleted[table] = conn.execute(query.format(t=ident), (n,)).rowcount
    context.log.info(f"Lignes supprimées : {deleted}")
    return dg.MaterializeResult(metadata={k: v for k, v in deleted.items()})


@dg.asset(
    key=["ops", "purge_dagster_runs"],
    group_name="ops",
    kinds={"python"},
    description="Supprime les runs Dagster de plus de 3 jours et les vieux artefacts dbt.",
)
def purge_dagster_runs(context: dg.AssetExecutionContext):
    # ~100 Mo de journaux par jour dans la base `dagster` : 3 jours suffisent au diagnostic
    cutoff = datetime.now(UTC) - timedelta(days=3)
    records = context.instance.get_run_records(
        filters=dg.RunsFilter(created_before=cutoff), limit=2000
    )
    for rec in records:
        context.instance.delete_run(rec.dagster_run.run_id)

    # dagster-dbt écrit les artefacts de chaque run dans dbt/target/<id> : on nettoie.
    removed_dirs = 0
    target = lyon_dbt_project.project_dir / "target"
    for child in target.iterdir() if target.exists() else []:
        if child.is_dir() and time.time() - child.stat().st_mtime > 86400:
            shutil.rmtree(child, ignore_errors=True)
            removed_dirs += 1
    return dg.MaterializeResult(
        metadata={"runs_deleted": len(records), "dbt_target_dirs_removed": removed_dirs}
    )
