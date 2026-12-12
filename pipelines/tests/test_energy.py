from datetime import UTC, date, datetime, timedelta

import pytest

from lyon_pipelines.energy import (
    BRENT_FIRST_DATE,
    ECB_FIRST_DATE,
    ECO2MIX_LOW_CARBON_FIELDS,
    ECO2MIX_PRODUCTION_FIELDS,
    brent_start_date,
    complete_records,
    ecb_start_period,
    eco2mix_where,
    eco2mix_window_start,
    fuel_summary,
    fuel_where,
    last_measured_at,
    latest_reading,
    parse_ecb_csv,
    parse_fred_csv,
    parse_timestamp,
    to_number,
)
from tests.energy_fixture import (
    ECB_FX_CSV,
    FRED_BRENT_CSV,
    eco2mix_regional_records,
    fuel_stations,
)


# ── Conversions tolérantes ───────────────────────────────────────────────────
@pytest.mark.parametrize(
    ("raw", "expected"),
    [(8567, 8567.0), ("-1", -1.0), ("1,989", 1.989), ("1 234", 1234.0), (".", None)],
)
def test_to_number_accepts_source_formats(raw, expected):
    assert to_number(raw) == expected


@pytest.mark.parametrize("raw", [None, "", "…", "abc", True, float("nan")])
def test_to_number_rejects_missing_or_invalid(raw):
    assert to_number(raw) is None


def test_parse_timestamp_requires_timezone():
    assert parse_timestamp("2026-12-12T11:00:00+00:00") == datetime(2026, 12, 12, 11, tzinfo=UTC)
    assert parse_timestamp("2026-12-12T11:00:00Z") == datetime(2026, 12, 12, 11, tzinfo=UTC)
    assert parse_timestamp("2026-12-12 11:00") is None  # sans fuseau : ambigu
    assert parse_timestamp(None) is None


# ── éCO2mix ──────────────────────────────────────────────────────────────────
def test_complete_records_drop_prefilled_future_slots():
    records = eco2mix_regional_records()
    complete = complete_records(records)
    assert len(records) == 4
    assert len(complete) == 3
    assert all(r["consommation"] is not None for r in complete)


def test_fixture_respects_the_power_balance():
    """Même identité que le test dbt assert_power_mix_balanced."""
    for r in complete_records(eco2mix_regional_records()):
        production = sum(to_number(r[f]) for f in ECO2MIX_PRODUCTION_FIELDS)
        storage = to_number(r["stockage_batterie"]) + to_number(r["destockage_batterie"])
        balance = production + to_number(r["ech_physiques"]) + to_number(r["pompage"]) + storage
        assert balance == pytest.approx(to_number(r["consommation"]))


def test_latest_reading_summarises_the_last_quarter_hour():
    reading = latest_reading(eco2mix_regional_records())
    assert reading["measured_at"] == "2026-12-12T11:00:00+00:00"
    assert reading["consumption_mw"] == 8567
    assert reading["production_mw"] == 14564
    assert reading["exchanges_mw"] == -5996
    low_carbon = 14564 - 300  # tout sauf le thermique
    assert reading["low_carbon_share"] == round(low_carbon / 14564, 4)
    assert "thermique" not in ECO2MIX_LOW_CARBON_FIELDS
    assert latest_reading([]) is None


def test_last_measured_at_spans_snapshots_and_ignores_empty_ones():
    older = eco2mix_regional_records()[:1]
    newer = eco2mix_regional_records()
    assert last_measured_at([None, [], older, newer]) == datetime(2026, 12, 12, 11, tzinfo=UTC)
    assert last_measured_at([None, []]) is None


def test_eco2mix_window_first_load_then_sliding_with_revision_lookback():
    now = datetime(2026, 12, 12, 12, tzinfo=UTC)
    assert eco2mix_window_start(None, now) == now - timedelta(days=7)
    last = datetime(2026, 12, 12, 11, tzinfo=UTC)
    assert eco2mix_window_start(last, now) == last - timedelta(hours=3)
    # collecte arrêtée un mois : on ne remonte pas au-delà d'une semaine
    assert eco2mix_window_start(now - timedelta(days=30), now) == now - timedelta(days=7)


def test_eco2mix_where_clause():
    since = datetime(2026, 12, 12, 8, tzinfo=UTC)
    regional = eco2mix_where(since, 'Auvergne-Rhône-Alpes"; drop')
    assert regional.startswith('libelle_region = "Auvergne-Rhône-Alpes; drop"')
    assert "date_heure >= date'2026-12-12T08:00:00Z'" in regional
    assert "consommation is not null" in regional
    assert "libelle_region" not in eco2mix_where(since)  # jeu national


# ── Carburants ───────────────────────────────────────────────────────────────
def test_fuel_where_lists_postal_codes():
    assert fuel_where(["69001", " 69100 ", ""]) == 'cp in ("69001", "69100")'
    with pytest.raises(ValueError):
        fuel_where([])


def test_fuel_summary_counts_stations_and_medians():
    summary = fuel_summary(fuel_stations())
    assert summary["stations"] == 3
    assert summary["gazole_stations"] == 3
    assert summary["gazole_median_eur_l"] == 1.989  # « 1,989 » en texte est bien lu
    assert summary["sp98_stations"] == 2
    assert summary["sp98_median_eur_l"] == round((2.013 + 2.039) / 2, 3)
    assert summary["e85_stations"] == 1
    assert summary["gplc_stations"] == 0
    assert "gplc_median_eur_l" not in summary


def test_postal_codes_cover_lyon_and_can_be_overridden(monkeypatch):
    from lyon_pipelines.config import fuel_postal_codes

    monkeypatch.delenv("FUEL_POSTAL_CODES", raising=False)
    codes = fuel_postal_codes()
    assert {f"6900{i}" for i in range(1, 10)} <= set(codes)
    assert "69100" in codes  # Villeurbanne
    assert len(codes) == len(set(codes))
    monkeypatch.setenv("FUEL_POSTAL_CODES", "69003, 69007")
    assert fuel_postal_codes() == ["69003", "69007"]


# ── Brent (FRED) ─────────────────────────────────────────────────────────────
def test_parse_fred_csv_skips_holidays_and_bad_rows():
    observations = parse_fred_csv(FRED_BRENT_CSV, "DCOILBRENTEU")
    assert observations == [
        {"date": "2026-12-03", "value": 97.10},
        {"date": "2026-12-04", "value": 96.89},
        {"date": "2026-12-08", "value": 101.36},
    ]


def test_parse_fred_csv_accepts_the_legacy_header():
    legacy = "DATE,DCOILBRENTEU\n2020-04-21,9.12\n"
    assert parse_fred_csv(legacy, "DCOILBRENTEU") == [{"date": "2020-04-21", "value": 9.12}]
    assert parse_fred_csv("", "DCOILBRENTEU") == []


def test_brent_start_date():
    assert brent_start_date(None) == BRENT_FIRST_DATE
    assert brent_start_date(date(2026, 12, 8)) == date(2026, 11, 8)


# ── BCE ──────────────────────────────────────────────────────────────────────
def test_parse_ecb_csv_sorts_dedupes_and_skips_missing_values():
    observations = parse_ecb_csv(ECB_FX_CSV)
    assert [o["date"] for o in observations] == ["2026-12-09", "2026-12-10", "2026-12-11"]
    assert observations[1]["value"] == 1.0855  # la ligne sans valeur est ignorée
    assert observations[0]["currency"] == "USD"
    assert observations[0]["currency_denom"] == "EUR"
    assert all(o["value"] > 0 for o in observations)


def test_ecb_start_period():
    assert ecb_start_period(None) == ECB_FIRST_DATE
    assert ecb_start_period(date(2026, 12, 11)) == date(2026, 12, 1)
    assert ecb_start_period(date(1999, 1, 5)) == ECB_FIRST_DATE
