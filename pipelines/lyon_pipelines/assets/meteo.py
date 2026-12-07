"""Météo — Open-Meteo (gratuit, sans clé).

- weather_forecast : toutes les 15 min, conditions actuelles + horaire (2 jours
  passés, 7 jours à venir) + quotidien. Sert au live ET à l'historique récent.
- weather_archive : rattrapage historique (réanalyse ERA5, ~5 jours de retard).
  S'auto-complète chaque jour : 1 an au premier lancement, puis les jours manquants.
"""

from datetime import date, timedelta

import dagster as dg

from lyon_pipelines.config import LYON_LAT, LYON_LON, TIMEZONE
from lyon_pipelines.resources import HttpClientResource, PostgresResource
from lyon_pipelines.resources.http import build_url

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"

CURRENT_VARS = [
    "temperature_2m",
    "apparent_temperature",
    "relative_humidity_2m",
    "precipitation",
    "weather_code",
    "cloud_cover",
    "wind_speed_10m",
    "is_day",
]
HOURLY_VARS = [
    "temperature_2m",
    "apparent_temperature",
    "relative_humidity_2m",
    "precipitation",
    "precipitation_probability",
    "snowfall",
    "weather_code",
    "cloud_cover",
    "wind_speed_10m",
]
ARCHIVE_HOURLY_VARS = [v for v in HOURLY_VARS if v != "precipitation_probability"]
DAILY_VARS = [
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_sum",
    "precipitation_probability_max",
    "wind_speed_10m_max",
    "sunrise",
    "sunset",
]

ARCHIVE_LAG_DAYS = 6
ARCHIVE_FIRST_LOAD_DAYS = 365
ARCHIVE_CHUNK_DAYS = 92


@dg.asset(
    key=["raw", "weather_forecast"],
    group_name="meteo",
    kinds={"python", "postgres"},
    description="Prévisions et conditions actuelles Open-Meteo (snapshot toutes les 15 min).",
)
def weather_forecast(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    params = {
        "latitude": LYON_LAT,
        "longitude": LYON_LON,
        "current": ",".join(CURRENT_VARS),
        "hourly": ",".join(HOURLY_VARS),
        "daily": ",".join(DAILY_VARS),
        "past_days": 2,
        "forecast_days": 7,
        "timezone": TIMEZONE,
    }
    payload = http.get_json(FORECAST_URL, params=params)
    postgres.insert_raw("weather_forecast", build_url(FORECAST_URL, params), [payload])
    current = payload.get("current", {})
    context.log.info(f"Météo actuelle : {current.get('temperature_2m')} °C")
    return dg.MaterializeResult(
        metadata={
            "temperature_c": current.get("temperature_2m"),
            "weather_code": current.get("weather_code"),
            "hourly_points": len(payload.get("hourly", {}).get("time", [])),
        }
    )


def _archive_ranges(last_loaded: date | None, today: date) -> list[tuple[date, date]]:
    """Découpe la période manquante en tranches (pour garder des réponses de taille raisonnable)."""
    end = today - timedelta(days=ARCHIVE_LAG_DAYS)
    start = (
        last_loaded + timedelta(days=1)
        if last_loaded
        else today - timedelta(days=ARCHIVE_FIRST_LOAD_DAYS)
    )
    ranges = []
    while start <= end:
        chunk_end = min(start + timedelta(days=ARCHIVE_CHUNK_DAYS - 1), end)
        ranges.append((start, chunk_end))
        start = chunk_end + timedelta(days=1)
    return ranges


@dg.asset(
    key=["raw", "weather_archive"],
    group_name="meteo",
    kinds={"python", "postgres"},
    description="Historique météo horaire (Open-Meteo Archive / ERA5), complété chaque jour.",
)
def weather_archive(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    with postgres.connect() as conn:
        postgres.ensure_raw_table(conn, "weather_archive")
        row = conn.execute(
            "SELECT max((payload -> 'hourly' -> 'time' ->> -1)::date) FROM raw.weather_archive"
        ).fetchone()
    last_loaded = row[0] if row else None
    ranges = _archive_ranges(last_loaded, date.today())
    if not ranges:
        context.log.info("Historique déjà à jour.")
    for start, end in ranges:
        params = {
            "latitude": LYON_LAT,
            "longitude": LYON_LON,
            "start_date": start.isoformat(),
            "end_date": end.isoformat(),
            "hourly": ",".join(ARCHIVE_HOURLY_VARS),
            "timezone": TIMEZONE,
        }
        payload = http.get_json(ARCHIVE_URL, params=params)
        postgres.insert_raw("weather_archive", build_url(ARCHIVE_URL, params), [payload])
        context.log.info(f"Archive chargée : {start} → {end}")
    return dg.MaterializeResult(
        metadata={
            "chunks_loaded": len(ranges),
            "loaded_until": ranges[-1][1].isoformat() if ranges else str(last_loaded),
        }
    )
