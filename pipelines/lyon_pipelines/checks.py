"""Asset checks hors dbt : fraîcheur des sources et qualité du brut.

Fraîcheur — une seule source de vérité : les seuils `freshness` déclarés dans
dbt (models/staging/_sources.yml). On les lit dans le manifest et on génère un
check par table brute, évalué toutes les 15 min par le job `freshness_checks`
(indépendamment des collectes : si une collecte s'arrête, c'est justement là
qu'il faut vérifier). Retard > warn_after → avertissement ; > error_after → erreur.
Le sensor `check_failure_alert` transforme ces échecs en alertes.

Une table vide (source jamais collectée, ex. TCL officiel sans identifiants) ne
déclenche pas d'erreur : elle est signalée en métadonnée.
"""

import json
from datetime import timedelta
from typing import Any

import dagster as dg
from psycopg import sql

from lyon_pipelines.assets.dbt import lyon_dbt_project
from lyon_pipelines.resources import PostgresResource

PERIODS = {"minute": "minutes", "hour": "hours", "day": "days"}


def _to_timedelta(rule: dict[str, Any] | None) -> timedelta | None:
    if not rule or not rule.get("count") or not rule.get("period"):
        return None
    return timedelta(**{PERIODS[rule["period"]]: rule["count"]})


def freshness_rules(manifest: dict[str, Any]) -> dict[str, tuple[timedelta, timedelta, str]]:
    """{table: (warn_after, error_after, loaded_at_field)} pour chaque source `raw` dbt
    qui déclare une fraîcheur."""
    rules = {}
    for node in manifest.get("sources", {}).values():
        if node.get("source_name") != "raw":
            continue
        freshness = node.get("freshness") or node.get("config", {}).get("freshness") or {}
        warn = _to_timedelta(freshness.get("warn_after"))
        error = _to_timedelta(freshness.get("error_after"))
        loaded_at = node.get("loaded_at_field") or node.get("config", {}).get("loaded_at_field")
        if warn and error and loaded_at:
            rules[node["name"]] = (warn, error, loaded_at)
    return rules


def freshness_verdict(
    age: timedelta | None, warn: timedelta, error: timedelta
) -> tuple[bool, dg.AssetCheckSeverity, str]:
    """(réussi ?, sévérité, libellé) pour un âge donné (None = table vide)."""
    if age is None:
        return True, dg.AssetCheckSeverity.WARN, "jamais collectée"
    if age > error:
        return False, dg.AssetCheckSeverity.ERROR, "arrêtée"
    if age > warn:
        return False, dg.AssetCheckSeverity.WARN, "en retard"
    return True, dg.AssetCheckSeverity.WARN, "à jour"


def _freshness_checks(rules: dict[str, tuple[timedelta, timedelta, str]]):
    """Un check par table, mais une seule étape et une seule requête pour tous."""
    tables = sorted(rules)

    @dg.multi_asset_check(
        name="freshness",
        can_subset=True,  # le job d'une collecte n'évalue que le check de sa table
        specs=[
            dg.AssetCheckSpec(
                "freshness",
                asset=dg.AssetKey(["raw", table]),
                description=(
                    f"Dernière donnée reçue il y a moins de {rules[table][0]} (avertissement) / "
                    f"{rules[table][1]} (erreur). Seuils déclarés dans dbt (_sources.yml)."
                ),
            )
            for table in tables
        ],
    )
    def _check(context: dg.AssetCheckExecutionContext, postgres: PostgresResource):
        selected = sorted(key.asset_key.path[-1] for key in context.selected_asset_check_keys)
        query = sql.SQL(" UNION ALL ").join(
            sql.SQL("SELECT {n}, max({c}), now() - max({c}) FROM {t}").format(
                n=sql.Literal(table),
                c=sql.Identifier(rules[table][2]),
                t=sql.Identifier("raw", table),
            )
            for table in selected
        )
        for table, last, age in postgres.fetch_all(query):
            warn, error, _ = rules[table]
            passed, severity, label = freshness_verdict(age, warn, error)
            yield dg.AssetCheckResult(
                asset_key=dg.AssetKey(["raw", table]),
                check_name="freshness",
                passed=passed,
                severity=severity,
                metadata={
                    "state": label,
                    "last_loaded_at": last.isoformat() if last else "–",
                    "age_minutes": round(age.total_seconds() / 60, 1) if age is not None else -1,
                    "warn_after_minutes": warn.total_seconds() / 60,
                    "error_after_minutes": error.total_seconds() / 60,
                },
            )

    return _check


def _load_manifest() -> dict[str, Any]:
    path = lyon_dbt_project.manifest_path
    return json.loads(path.read_text()) if path.exists() else {}


freshness_checks = [_freshness_checks(freshness_rules(_load_manifest()))]


# ── Qualité du brut ──────────────────────────────────────────────────────────
VELOV_MIN_STATIONS = 400  # ~460 stations ; en dessous, la réponse WFS est tronquée


@dg.asset_check(
    asset=dg.AssetKey(["raw", "velov_stations"]),
    name="complete_snapshot",
    description=(
        f"Le dernier snapshot Vélo'v contient au moins {VELOV_MIN_STATIONS} stations et "
        "des vélos disponibles (sinon : réponse tronquée ou réseau à l'arrêt)."
    ),
)
def velov_complete_snapshot(postgres: PostgresResource) -> dg.AssetCheckResult:
    rows = postgres.fetch_all(
        """
        SELECT jsonb_array_length(payload -> 'features'),
               (SELECT sum((f -> 'properties' ->> 'available_bikes')::int)
                FROM jsonb_array_elements(payload -> 'features') f)
        FROM raw.velov_stations ORDER BY id DESC LIMIT 1
        """
    )
    if not rows:
        return dg.AssetCheckResult(passed=True, metadata={"state": "jamais collectée"})
    stations, bikes = rows[0]
    return dg.AssetCheckResult(
        passed=stations >= VELOV_MIN_STATIONS and (bikes or 0) > 0,
        metadata={"stations": stations, "available_bikes": bikes or 0},
    )


quality_checks = [velov_complete_snapshot]
