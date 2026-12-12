"""Énergie à Lyon : le mix électrique de la région et le prix des carburants à la pompe
face au pétrole brut (sources ouvertes, sans clé).

- eco2mix_regional : RTE éCO2mix temps réel, Auvergne-Rhône-Alpes (ODRÉ), 15 min.
  Consommation, production par filière (Bugey, Saint-Alban, barrages du Rhône…),
  échanges avec les régions voisines.
- eco2mix_national : RTE éCO2mix temps réel, France, 15 min. Sert au taux de CO2
  officiel (g/kWh) et au facteur d'émission des filières combustibles, appliqué à la
  production régionale (le jeu régional ne publie pas de taux de CO2).
- fuel_prices_lyon : prix à la pompe des stations de la Métropole (flux instantané
  officiel, data.economie.gouv.fr), toutes les 30 min.
- brent_prices : Brent daté en USD/baril (EIA via FRED), quotidien.
- ecb_fx_rates : taux de référence BCE EUR/USD, quotidien (Brent en €/L).

Le parsing (fonctions pures, testées) est dans lyon_pipelines/energy.py.
"""

from datetime import UTC, date, datetime

import dagster as dg
from psycopg import sql

from lyon_pipelines.config import (
    ECB_DATA_API,
    ECB_FX_SERIES,
    ECO2MIX_NATIONAL_DATASET,
    ECO2MIX_REGIONAL_DATASET,
    FRED_BRENT_SERIES,
    FRED_GRAPH_CSV,
    FUEL_PRICES_API,
    ODRE_DATASETS_API,
    eco2mix_region,
    fuel_postal_codes,
)
from lyon_pipelines.energy import (
    FUEL_FIELDS,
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
)
from lyon_pipelines.resources import HttpClientResource, PostgresResource
from lyon_pipelines.resources.http import build_url

ECB_FX_URL = f"{ECB_DATA_API}/{ECB_FX_SERIES}"
FUEL_EXPORT_URL = f"{FUEL_PRICES_API}/exports/json"


def _collect_eco2mix(
    context: dg.AssetExecutionContext,
    http: HttpClientResource,
    postgres: PostgresResource,
    table: str,
    dataset: str,
    region: str | None,
) -> dg.MaterializeResult:
    """Fenêtre glissante : depuis le dernier quart d'heure déjà chargé (moins 3 h)."""
    with postgres.connect() as conn:
        ident = postgres.ensure_raw_table(conn, table)
        recent = conn.execute(
            sql.SQL("SELECT payload -> 'results' FROM {} ORDER BY id DESC LIMIT 4").format(ident)
        ).fetchall()
    since = eco2mix_window_start(last_measured_at(r[0] for r in recent), datetime.now(UTC))
    url = f"{ODRE_DATASETS_API}/{dataset}/exports/json"
    params = {"where": eco2mix_where(since, region), "order_by": "date_heure", "timezone": "UTC"}
    records = http.get_json(url, params=params)
    if not isinstance(records, list):
        raise dg.Failure(description=f"Réponse ODRÉ inattendue : {type(records).__name__}")
    postgres.insert_raw(
        table,
        build_url(url, params),
        [{"region": region, "since": since.isoformat(), "results": records}],
    )
    complete = complete_records(records)
    context.log.info(f"{dataset} depuis {since:%d/%m %H:%M} UTC : {len(complete)} quarts d'heure")
    metadata = {"records": len(records), "complete_records": len(complete)}
    metadata["since"] = since.isoformat()
    if region:
        metadata |= {k: v for k, v in (latest_reading(records) or {}).items() if v is not None}
    return dg.MaterializeResult(metadata=metadata)


@dg.asset(
    key=["raw", "eco2mix_regional"],
    group_name="energie",
    kinds={"python", "postgres"},
    description=(
        "Mix électrique temps réel d'Auvergne-Rhône-Alpes (RTE éCO2mix via ODRÉ) : "
        "consommation, production par filière, échanges. Toutes les 15 min."
    ),
)
def eco2mix_regional(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    return _collect_eco2mix(
        context, http, postgres, "eco2mix_regional", ECO2MIX_REGIONAL_DATASET, eco2mix_region()
    )


@dg.asset(
    key=["raw", "eco2mix_national"],
    group_name="energie",
    kinds={"python", "postgres"},
    description=(
        "Mix électrique temps réel de la France (RTE éCO2mix via ODRÉ), dont le taux de CO2 "
        "officiel et la production par combustible. Toutes les 15 min."
    ),
)
def eco2mix_national(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    return _collect_eco2mix(
        context, http, postgres, "eco2mix_national", ECO2MIX_NATIONAL_DATASET, None
    )


@dg.asset(
    key=["raw", "fuel_prices_lyon"],
    group_name="energie",
    kinds={"python", "postgres"},
    description=(
        "Prix à la pompe des stations de la Métropole de Lyon (flux instantané officiel "
        "des prix des carburants), toutes les 30 min."
    ),
)
def fuel_prices_lyon(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    codes = fuel_postal_codes()
    params = {"where": fuel_where(codes), "select": ",".join(FUEL_FIELDS), "order_by": "id"}
    stations = http.get_json(FUEL_EXPORT_URL, params=params)
    if not isinstance(stations, list):
        raise dg.Failure(description=f"Réponse inattendue : {type(stations).__name__}")
    postgres.insert_raw(
        "fuel_prices_lyon",
        build_url(FUEL_EXPORT_URL, params),
        [{"postal_codes": codes, "results": stations}],
    )
    summary = fuel_summary(stations)
    context.log.info(
        f"{summary['stations']} stations, gazole médian {summary.get('gazole_median_eur_l')} €/L"
    )
    return dg.MaterializeResult(metadata=summary)


@dg.asset(
    key=["raw", "brent_prices"],
    group_name="energie",
    kinds={"python", "postgres"},
    description=(
        "Brent daté en USD/baril (EIA, série FRED DCOILBRENTEU), quotidien. Premier passage : "
        "depuis 2000 ; ensuite les 30 derniers jours."
    ),
)
def brent_prices(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    with postgres.connect() as conn:
        postgres.ensure_raw_table(conn, "brent_prices")
        row = conn.execute(
            "SELECT payload -> 'observations' -> -1 ->> 'date' "
            "FROM raw.brent_prices ORDER BY id DESC LIMIT 1"
        ).fetchone()
    last_date = date.fromisoformat(row[0]) if row and row[0] else None
    start = brent_start_date(last_date)
    params = {"id": FRED_BRENT_SERIES, "cosd": start.isoformat()}
    observations = parse_fred_csv(
        http.request("GET", FRED_GRAPH_CSV, params=params).text, FRED_BRENT_SERIES
    )
    if not observations and last_date is None:
        raise dg.Failure(description="Aucune cotation Brent lue au premier chargement.")
    postgres.insert_raw(
        "brent_prices",
        build_url(FRED_GRAPH_CSV, params),
        [{"series": FRED_BRENT_SERIES, "unit": "USD/bbl", "observations": observations}],
    )
    latest = observations[-1] if observations else {}
    context.log.info(f"Brent : {len(observations)} cotations depuis {start}")
    return dg.MaterializeResult(
        metadata={
            "observations": len(observations),
            "start_date": start.isoformat(),
            "last_date": latest.get("date", "–"),
            "usd_per_bbl": latest.get("value", 0.0),
        }
    )


@dg.asset(
    key=["raw", "ecb_fx_rates"],
    group_name="energie",
    kinds={"python", "postgres"},
    description=(
        "Taux de référence BCE EUR/USD (dollars pour 1 euro), quotidien. Premier passage : "
        "toute la série depuis 1999 ; ensuite les 10 derniers jours."
    ),
)
def ecb_fx_rates(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    with postgres.connect() as conn:
        postgres.ensure_raw_table(conn, "ecb_fx_rates")
        row = conn.execute(
            "SELECT payload -> 'observations' -> -1 ->> 'date' "
            "FROM raw.ecb_fx_rates ORDER BY id DESC LIMIT 1"
        ).fetchone()
    last_date = date.fromisoformat(row[0]) if row and row[0] else None
    start = ecb_start_period(last_date)
    params = {"format": "csvdata", "startPeriod": start.isoformat()}
    observations = parse_ecb_csv(http.request("GET", ECB_FX_URL, params=params).text)
    if not observations and last_date is None:
        raise dg.Failure(description="Aucun taux BCE lu au premier chargement : format inattendu.")
    postgres.insert_raw(
        "ecb_fx_rates",
        build_url(ECB_FX_URL, params),
        [{"series_key": ECB_FX_SERIES.replace("/", "."), "observations": observations}],
    )
    latest = observations[-1] if observations else {}
    context.log.info(f"BCE : {len(observations)} fixings depuis {start}")
    return dg.MaterializeResult(
        metadata={
            "observations": len(observations),
            "start_period": start.isoformat(),
            "last_date": latest.get("date", "–"),
            "usd_per_eur": latest.get("value", 0.0),
        }
    )
