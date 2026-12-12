"""Sauvegarde de la base `lyon` — et preuve qu'elle se restaure.

- ops/database_backup : `pg_dump` au format custom (compressé), écrit dans
  BACKUP_DIR avec un fichier `.json` à côté (volumes des tables clés au moment
  du dump). Rotation : 7 quotidiennes + 4 hebdomadaires (dimanche). Copie hors
  site sur un stockage S3-compatible si BACKUP_S3_* est configuré, avec la même
  rotation.
- check `restore_test` : restaure les tables de faits du dernier dump dans une
  base jetable et compare les volumes au fichier `.json`. Une sauvegarde qu'on
  n'a jamais restaurée n'est pas une sauvegarde.

La base `dagster` (historique des runs) n'est pas sauvegardée : elle se
reconstruit d'elle-même et n'a pas de valeur pour le site.
"""

import json
import os
import subprocess
import time
from datetime import UTC, date, datetime
from pathlib import Path

import dagster as dg
import psycopg
from psycopg import sql

from lyon_pipelines.config import BACKUP_DIR, BACKUP_KEEP_DAILY, BACKUP_KEEP_WEEKLY, backup_s3
from lyon_pipelines.resources import PostgresResource

PREFIX = "lyon-"
SUFFIX = ".dump"
# Tables restaurées par le test : l'historique agrégé, qui ne peut pas être
# reconstruit une fois le brut purgé.
RESTORE_TEST_TABLES = [
    ("marts", "fct_velov_station_hourly"),
    ("marts", "fct_velov_network_hourly"),
    ("marts", "fct_weather_hourly"),
    ("marts", "fct_tcl_rt_trip_delays"),
]
RESTORE_DB = "lyon_restore_check"


def backup_name(at: datetime) -> str:
    return f"{PREFIX}{at:%Y%m%d-%H%M%S}{SUFFIX}"


def backup_date(name: str) -> date | None:
    """`lyon-20261208-040012.dump` → 2026-12-08 (None si le nom ne correspond pas)."""
    if not (name.startswith(PREFIX) and name.endswith(SUFFIX)):
        return None
    try:
        return datetime.strptime(name[len(PREFIX) : -len(SUFFIX)], "%Y%m%d-%H%M%S").date()
    except ValueError:
        return None


def backups_to_keep(names: list[str], keep_daily: int, keep_weekly: int) -> set[str]:
    """Rotation grand-père/père : les `keep_daily` jours les plus récents (une
    sauvegarde par jour) + les `keep_weekly` dimanches les plus récents.
    Les noms qui ne sont pas des sauvegardes ne sont jamais supprimés."""
    dated = sorted(((d, n) for n in names if (d := backup_date(n)) is not None), reverse=True)
    keep = {n for n in names if backup_date(n) is None}
    days_seen: set[date] = set()
    sundays_seen: set[date] = set()
    for day, name in dated:  # du plus récent au plus ancien
        if day not in days_seen and len(days_seen) < keep_daily:
            days_seen.add(day)
            keep.add(name)
        if day.weekday() == 6 and day not in sundays_seen and len(sundays_seen) < keep_weekly:
            sundays_seen.add(day)
            keep.add(name)
    return keep


def _pg_env(postgres: PostgresResource) -> dict[str, str]:
    return {
        **os.environ,
        "PGHOST": postgres.host,
        "PGPORT": str(postgres.port),
        "PGUSER": postgres.user,
        "PGPASSWORD": postgres.password,
    }


# Plafond d'un pg_dump / pg_restore (quelques minutes en temps normal). Sans lui,
# un outil bloqué (verrou, réseau) occuperait pour toujours l'un des 2 créneaux
# de run de l'instance et bloquerait les jobs de collecte.
PG_TOOL_TIMEOUT_S = 30 * 60


def _run(args: list[str], env: dict[str, str]) -> str:
    """Lance un outil PostgreSQL ; en cas d'échec, son message d'erreur remonte dans Dagster."""
    result = subprocess.run(
        args, env=env, capture_output=True, text=True, timeout=PG_TOOL_TIMEOUT_S
    )
    if result.returncode != 0:
        raise RuntimeError(f"{args[0]} a échoué : {result.stderr.strip()[-2000:]}")
    return result.stdout


def _table_counts(postgres: PostgresResource) -> dict[str, int]:
    counts = {}
    with postgres.connect() as conn:
        for schema, table in RESTORE_TEST_TABLES:
            exists = conn.execute(
                "SELECT to_regclass(%s) IS NOT NULL", (f"{schema}.{table}",)
            ).fetchone()[0]
            if exists:
                counts[f"{schema}.{table}"] = conn.execute(
                    sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(schema, table))
                ).fetchone()[0]
    return counts


def _s3_client(conf: dict[str, str]):
    import boto3  # import tardif : inutile (et coûteux en RAM) hors de cet asset

    return boto3.client(
        "s3",
        endpoint_url=conf["endpoint_url"],
        aws_access_key_id=conf["access_key"],
        aws_secret_access_key=conf["secret_key"],
        region_name=conf["region"],
    )


def _upload_and_rotate_s3(conf: dict[str, str], files: list[Path], log) -> int:
    client = _s3_client(conf)
    for path in files:
        client.upload_file(str(path), conf["bucket"], conf["prefix"] + path.name)
    listed = client.list_objects_v2(Bucket=conf["bucket"], Prefix=conf["prefix"])
    remote = [o["Key"][len(conf["prefix"]) :] for o in listed.get("Contents", [])]
    dumps = [n for n in remote if n.endswith(SUFFIX)]
    keep = backups_to_keep(dumps, BACKUP_KEEP_DAILY, BACKUP_KEEP_WEEKLY)
    removed = 0
    for name in dumps:
        if name not in keep:
            for key in (name, name.removesuffix(SUFFIX) + ".json"):
                client.delete_object(Bucket=conf["bucket"], Key=conf["prefix"] + key)
            removed += 1
    log.info(
        f"S3 : {len(files)} fichier(s) envoyé(s), {removed} ancienne(s) sauvegarde(s) supprimée(s)"
    )
    return removed


@dg.asset(
    key=["ops", "database_backup"],
    group_name="ops",
    kinds={"postgres"},
    description="Sauvegarde quotidienne de la base (pg_dump) avec rotation et copie hors site.",
)
def database_backup(
    context: dg.AssetExecutionContext, postgres: PostgresResource
) -> dg.MaterializeResult:
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    now = datetime.now(UTC)
    target = BACKUP_DIR / backup_name(now)
    partial = target.with_suffix(".partial")
    counts = _table_counts(postgres)

    started = time.monotonic()
    _run(
        [
            "pg_dump",
            "--format=custom",
            "--compress=6",
            "--no-owner",
            f"--file={partial}",
            postgres.dbname,
        ],
        _pg_env(postgres),
    )
    partial.rename(target)  # le fichier n'apparaît qu'une fois complet
    sidecar = target.with_suffix(".json")
    sidecar.write_text(
        json.dumps(
            {"created_at": now.isoformat(), "database": postgres.dbname, "counts": counts}, indent=2
        )
    )
    duration = round(time.monotonic() - started, 1)
    size = target.stat().st_size
    context.log.info(f"Sauvegarde écrite : {target} ({size / 1e6:.1f} Mo en {duration} s)")

    # Rotation locale
    local = [p.name for p in BACKUP_DIR.glob(f"{PREFIX}*{SUFFIX}")]
    keep = backups_to_keep(local, BACKUP_KEEP_DAILY, BACKUP_KEEP_WEEKLY)
    removed = 0
    for name in local:
        if name not in keep:
            (BACKUP_DIR / name).unlink(missing_ok=True)
            (BACKUP_DIR / name).with_suffix(".json").unlink(missing_ok=True)
            removed += 1

    offsite = "désactivée"
    conf = backup_s3()
    if conf:
        _upload_and_rotate_s3(conf, [target, sidecar], context.log)
        offsite = f"s3://{conf['bucket']}/{conf['prefix']}"
    else:
        context.log.warning(
            "Pas de copie hors site (BACKUP_S3_* non configuré) : la sauvegarde reste sur le VPS."
        )

    return dg.MaterializeResult(
        metadata={
            "path": str(target),
            "size_mb": round(size / 1e6, 2),
            "duration_s": duration,
            "local_backups": len(keep),
            "removed": removed,
            "offsite": offsite,
            **{f"rows {k}": v for k, v in counts.items()},
        }
    )


def latest_backup(directory: Path = BACKUP_DIR) -> Path | None:
    dumps = sorted(directory.glob(f"{PREFIX}*{SUFFIX}")) if directory.exists() else []
    return dumps[-1] if dumps else None


@dg.asset_check(
    asset=database_backup,
    name="restore_test",
    description=(
        "Restaure les tables de faits du dernier dump dans une base jetable et vérifie "
        "que les volumes correspondent à ceux relevés au moment de la sauvegarde."
    ),
)
def restore_test(postgres: PostgresResource) -> dg.AssetCheckResult:
    dump = latest_backup()
    if dump is None:
        return dg.AssetCheckResult(passed=False, metadata={"error": "aucune sauvegarde trouvée"})
    expected = json.loads(dump.with_suffix(".json").read_text())["counts"]
    env = _pg_env(postgres)

    # 1) L'archive est lisible de bout en bout (table des matières complète).
    toc = _run(["pg_restore", "--list", str(dump)], env)
    toc_entries = sum(1 for line in toc.splitlines() if line and not line.startswith(";"))

    # 2) Restauration réelle des tables de faits dans une base temporaire.
    admin = psycopg.connect(
        host=postgres.host,
        port=postgres.port,
        user=postgres.user,
        password=postgres.password,
        dbname=postgres.dbname,
        autocommit=True,
    )
    restored: dict[str, int] = {}
    try:
        admin.execute(sql.SQL("DROP DATABASE IF EXISTS {}").format(sql.Identifier(RESTORE_DB)))
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(RESTORE_DB)))
        with psycopg.connect(
            host=postgres.host,
            port=postgres.port,
            user=postgres.user,
            password=postgres.password,
            dbname=RESTORE_DB,
            autocommit=True,
        ) as check_conn:
            check_conn.execute("CREATE SCHEMA marts")
        tables = [t for _, t in RESTORE_TEST_TABLES if f"marts.{t}" in expected]
        args = ["pg_restore", "--no-owner", "--schema=marts", f"--dbname={RESTORE_DB}"]
        args += [f"--table={t}" for t in tables]
        _run([*args, str(dump)], env)
        with psycopg.connect(
            host=postgres.host,
            port=postgres.port,
            user=postgres.user,
            password=postgres.password,
            dbname=RESTORE_DB,
        ) as check_conn:
            for table in tables:
                restored[f"marts.{table}"] = check_conn.execute(
                    sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier("marts", table))
                ).fetchone()[0]
    finally:
        admin.execute(sql.SQL("DROP DATABASE IF EXISTS {}").format(sql.Identifier(RESTORE_DB)))
        admin.close()

    # Le dump est un instantané pris juste après le comptage : on tolère 1 %
    # d'écart (un run dbt peut avoir ajouté quelques lignes entre les deux).
    mismatches = {
        table: {"attendu": n, "restauré": restored.get(table)}
        for table, n in expected.items()
        if restored.get(table) is None or abs(restored[table] - n) > max(1, n * 0.01)
    }
    return dg.AssetCheckResult(
        passed=not mismatches and toc_entries > 0,
        metadata={
            "dump": dump.name,
            "toc_entries": toc_entries,
            "restored_rows": dg.MetadataValue.json(restored),
            "mismatches": dg.MetadataValue.json(mismatches),
        },
    )
