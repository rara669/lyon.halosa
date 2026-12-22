"""Sauvegardes, alertes et checks de fraîcheur : la logique pure, sans base ni réseau."""

from datetime import date, datetime, timedelta

import dagster as dg

from lyon_pipelines.alerts import check_transitions
from lyon_pipelines.assets.backup import backup_date, backup_name, backups_to_keep
from lyon_pipelines.checks import freshness_rules, freshness_verdict


# ── Rotation des sauvegardes ─────────────────────────────────────────────────
def _daily_backups(start: date, days: int) -> list[str]:
    return [
        backup_name(datetime(d.year, d.month, d.day, 3, 30))
        for d in (start + timedelta(days=i) for i in range(days))
    ]


def test_backup_name_roundtrip():
    name = backup_name(datetime(2026, 12, 8, 3, 30, 12))
    assert name == "lyon-20261208-033012.dump"
    assert backup_date(name) == date(2026, 12, 8)
    assert backup_date("notes.txt") is None
    assert backup_date("lyon-pas-une-date.dump") is None


def test_rotation_keeps_7_daily_and_4_sundays():
    names = _daily_backups(date(2026, 10, 1), 60)  # 1er oct. → 29 nov. 2026
    keep = backups_to_keep(names, keep_daily=7, keep_weekly=4)
    kept_days = sorted(backup_date(n) for n in keep)
    # 7 derniers jours (23 → 29 nov.) + 4 derniers dimanches (8, 15, 22, 29 nov.)
    assert kept_days[-7:] == [date(2026, 11, d) for d in range(23, 30)]
    sundays = sorted(d for d in kept_days if d.weekday() == 6)
    assert sundays == [
        date(2026, 11, 8),
        date(2026, 11, 15),
        date(2026, 11, 22),
        date(2026, 11, 29),
    ]
    assert len(keep) == 7 + 3  # le dimanche 29 compte dans les deux


def test_rotation_one_backup_per_day_and_never_deletes_foreign_files():
    names = [
        "lyon-20261208-033000.dump",
        "lyon-20261208-120000.dump",  # 2e sauvegarde du même jour (lancée à la main)
        "README.txt",
    ]
    keep = backups_to_keep(names, keep_daily=7, keep_weekly=4)
    assert "README.txt" in keep
    assert "lyon-20261208-120000.dump" in keep  # la plus récente du jour
    assert "lyon-20261208-033000.dump" not in keep


# ── Alertes : seulement les changements d'état ───────────────────────────────
def test_check_transitions_alerts_once_then_on_recovery():
    evaluations = [
        ("raw/velov_stations:freshness", True, "WARN"),
        ("raw/velov_stations:freshness", False, "ERROR"),  # → alerte
        ("raw/velov_stations:freshness", False, "ERROR"),  # toujours rouge : silence
        ("raw/velov_stations:freshness", True, "WARN"),  # → retour au vert
    ]
    changes, state = check_transitions(evaluations, {})
    assert changes == [
        ("raw/velov_stations:freshness", False, "ERROR"),
        ("raw/velov_stations:freshness", True, "WARN"),
    ]
    assert state == {"raw/velov_stations:freshness": True}


def test_check_transitions_remembers_state_between_ticks():
    _, state = check_transitions([("a:c", False, "ERROR")], {})
    changes, _ = check_transitions([("a:c", False, "ERROR")], state)
    assert changes == []


# ── Fraîcheur : seuils lus dans le manifest dbt ─────────────────────────────
def test_freshness_rules_from_manifest():
    manifest = {
        "sources": {
            "source.lyon.raw.velov_stations": {
                "source_name": "raw",
                "name": "velov_stations",
                "loaded_at_field": "ingested_at",
                "freshness": {
                    "warn_after": {"count": 15, "period": "minute"},
                    "error_after": {"count": 1, "period": "hour"},
                },
            },
            "source.lyon.raw.gtfs_trips": {  # pas de seuil → pas de check
                "source_name": "raw",
                "name": "gtfs_trips",
                "freshness": {"warn_after": {"count": None, "period": None}},
            },
        }
    }
    assert freshness_rules(manifest) == {
        "velov_stations": (timedelta(minutes=15), timedelta(hours=1), "ingested_at")
    }


def test_freshness_verdict():
    warn, error = timedelta(minutes=15), timedelta(hours=1)
    assert freshness_verdict(timedelta(minutes=5), warn, error)[:2] == (
        True,
        dg.AssetCheckSeverity.WARN,
    )
    assert freshness_verdict(timedelta(minutes=20), warn, error)[:2] == (
        False,
        dg.AssetCheckSeverity.WARN,
    )
    assert freshness_verdict(timedelta(hours=2), warn, error)[:2] == (
        False,
        dg.AssetCheckSeverity.ERROR,
    )
    assert freshness_verdict(None, warn, error)[0] is True  # jamais collectée : pas d'alerte


def test_every_live_source_has_a_freshness_check():
    from lyon_pipelines.checks import freshness_checks

    checked = {key.asset_key.path[-1] for c in freshness_checks for key in c.check_keys}
    assert {"velov_stations", "weather_forecast", "tcl_rt_trip_updates", "air_quality"} <= checked
