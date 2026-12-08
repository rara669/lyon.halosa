"""Qualité de l'air — Open-Meteo Air Quality (modèle européen CAMS, gratuit, sans clé).

Ce sont des valeurs MODÉLISÉES sur une maille de ~10 km, pas des mesures de
station (Atmo AURA demande une clé d'API) : idéal pour des tendances et des
croisements avec la météo, pas pour une mesure rue par rue.
Snapshot horaire : conditions actuelles + horaire (J-2 → J+2).
"""

import dagster as dg

from lyon_pipelines.config import LYON_LAT, LYON_LON, TIMEZONE
from lyon_pipelines.resources import HttpClientResource, PostgresResource
from lyon_pipelines.resources.http import build_url

AIR_QUALITY_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
POLLUTANTS = ["european_aqi", "pm10", "pm2_5", "nitrogen_dioxide", "ozone"]


@dg.asset(
    key=["raw", "air_quality"],
    group_name="air",
    kinds={"python", "postgres"},
    description="Qualité de l'air à Lyon (indice européen, PM10, PM2.5, NO₂, O₃), chaque heure.",
)
def air_quality(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    params = {
        "latitude": LYON_LAT,
        "longitude": LYON_LON,
        "current": ",".join(POLLUTANTS),
        "hourly": ",".join(POLLUTANTS),
        "past_days": 2,
        "forecast_days": 2,
        "timezone": TIMEZONE,
    }
    payload = http.get_json(AIR_QUALITY_URL, params=params)
    postgres.insert_raw("air_quality", build_url(AIR_QUALITY_URL, params), [payload])
    current = payload.get("current", {})
    context.log.info(f"Indice européen actuel : {current.get('european_aqi')}")
    return dg.MaterializeResult(
        metadata={
            "european_aqi": current.get("european_aqi"),
            "pm2_5": current.get("pm2_5"),
            "hourly_points": len(payload.get("hourly", {}).get("time", [])),
        }
    )
