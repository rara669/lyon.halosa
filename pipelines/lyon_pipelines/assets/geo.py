"""Découpage territorial : arrondissements de Lyon + communes de la Métropole.

Sert à rattacher bars, événements, arrêts et stations à un "quartier".
"""

import dagster as dg

from lyon_pipelines.config import GRANDLYON_GEOSERVER, wfs_params
from lyon_pipelines.resources import HttpClientResource, PostgresResource
from lyon_pipelines.resources.http import build_url

LAYERS = [
    "metropole-de-lyon:adr_voie_lieu.adrarrond",  # 9 arrondissements de Lyon
    "metropole-de-lyon:adr_voie_lieu.adrcomgl",  # communes de la Métropole
]


@dg.asset(
    key=["raw", "geo_zones"],
    group_name="geo",
    kinds={"python", "postgres"},
    description="Polygones des arrondissements de Lyon et des communes de la Métropole.",
)
def geo_zones(http: HttpClientResource, postgres: PostgresResource) -> dg.MaterializeResult:
    url = f"{GRANDLYON_GEOSERVER}/metropole-de-lyon/ows"
    counts = {}
    for typename in LAYERS:
        params = wfs_params(typename)
        payload = http.get_json(url, params=params)
        postgres.insert_raw("geo_zones", build_url(url, params), [payload])
        counts[typename.split(".")[-1]] = len(payload.get("features", []))
    return dg.MaterializeResult(metadata=counts)
