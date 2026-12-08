"""Asset checks hors dbt : fraîcheur des sources et qualité du brut.

Fraîcheur — une seule source de vérité : les seuils `freshness` déclarés dans
dbt (models/staging/_sources.yml). On les lit dans le manifest et on génère un
check par table brute, évalué toutes les 10 min par le job `freshness_checks`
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


def _freshness_check(table: str, warn: timedelta, error: timedelta, loaded_at: str):
    @dg.asset_check(
        asset=dg.AssetKey(["raw", table]),
        name="freshness",
        description=(
            f"Dernière donnée reçue il y a moins de {warn} (avertissement) / {error} (erreur). "
            "Seuils déclarés dans dbt (_sources.yml)."
        ),
    )
    def _check(postgres: PostgresResource) -> dg.AssetCheckResult:
        row = postgres.fetch_all(
            sql.SQL("SELECT max({c}), now() - max({c}) FROM {t}").format(
                c=sql.Identifier(loaded_at), t=sql.Identifier("raw", table)
            )
        )[0]
        last, age = row
        passed, severity, label = freshness_verdict(age, warn, error)
        return dg.AssetCheckResult(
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


freshness_checks = [
    _freshness_check(table, warn, error, loaded_at)
    for table, (warn, error, loaded_at) in sorted(freshness_rules(_load_manifest()).items())
]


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
