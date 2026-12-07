"""Vélo'v — disponibilité temps réel des ~460 stations (open data, sans compte)."""

import dagster as dg

from lyon_pipelines.config import GRANDLYON_GEOSERVER, wfs_params
from lyon_pipelines.resources import HttpClientResource, PostgresResource
from lyon_pipelines.resources.http import build_url

# On ne demande que les colonnes utiles : la réponse passe de ~640 Ko à ~150 Ko,
# ce qui compte avec un snapshot toutes les 5 minutes.
PROPERTIES = [
    "number",
    "name",
    "address",
    "commune",
    "bike_stands",
    "available_bikes",
    "available_bike_stands",
    "status",
    "availability",
    "last_update",
    "lat",
    "lng",
    "total_stands",
]


@dg.asset(
    key=["raw", "velov_stations"],
    group_name="velov",
    kinds={"python", "postgres"},
    description="Snapshot temps réel des stations Vélo'v (toutes les 5 min).",
)
def velov_stations(http: HttpClientResource, postgres: PostgresResource) -> dg.MaterializeResult:
    url = f"{GRANDLYON_GEOSERVER}/metropole-de-lyon/ows"
    params = wfs_params("metropole-de-lyon:jcd_jcdecaux.jcdvelov", PROPERTIES)
    payload = http.get_json(url, params=params)
    features = payload.get("features", [])
    postgres.insert_raw("velov_stations", build_url(url, params), [payload])
    bikes = sum((f["properties"].get("available_bikes") or 0) for f in features)
    return dg.MaterializeResult(metadata={"stations": len(features), "available_bikes": bikes})
