"""Vie nocturne et événements.

- osm_nightlife : boîtes de nuit, bars et pubs depuis OpenStreetMap (API Overpass,
  licence ODbL). Plusieurs miroirs : l'instance principale est souvent saturée.
- events_openagenda : événements publics via l'API OpenAgenda (clé gratuite).

Note : Shotgun / Resident Advisor ne sont pas utilisés. Shotgun protège ses pages
contre les robots (Vercel Security Checkpoint) ; on ne contourne pas ce genre de
protection. OpenAgenda + OSM couvrent le besoin avec des données ouvertes.
"""

from typing import Any

import dagster as dg

from lyon_pipelines.config import METROPOLE_BBOX, openagenda_agenda_uids, openagenda_key
from lyon_pipelines.resources import HttpClientResource, PostgresResource
from lyon_pipelines.resources.http import build_url

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
OPENAGENDA_API = "https://api.openagenda.com/v2"
# Délai serveur demandé à Overpass ([timeout:…] de la requête). Le client attend
# un peu plus : avec le délai HTTP par défaut (60 s), une requête lente mais
# valide était abandonnée puis relancée 4 fois sur chaque miroir.
OVERPASS_SERVER_TIMEOUT_S = 90
OVERPASS_CLIENT_TIMEOUT_S = OVERPASS_SERVER_TIMEOUT_S + 30


def overpass_query() -> str:
    south, west, north, east = METROPOLE_BBOX
    return (
        f"[out:json][timeout:{OVERPASS_SERVER_TIMEOUT_S}];"
        f'nwr["amenity"~"^(nightclub|bar|pub)$"]({south},{west},{north},{east});'
        "out center tags;"
    )


@dg.asset(
    key=["raw", "osm_nightlife"],
    group_name="vie_nocturne",
    kinds={"python", "postgres"},
    description="Boîtes de nuit, bars et pubs de la Métropole (OpenStreetMap / Overpass).",
)
def osm_nightlife(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    query = overpass_query()
    errors = []
    for endpoint in OVERPASS_ENDPOINTS:
        try:
            payload = http.request_json(
                "POST", endpoint, data={"data": query}, timeout_seconds=OVERPASS_CLIENT_TIMEOUT_S
            )
        except Exception as exc:  # noqa: BLE001 — on essaie le miroir suivant
            errors.append(f"{endpoint}: {exc}")
            context.log.warning(f"Overpass indisponible ({endpoint}), miroir suivant…")
            continue
        if not payload.get("elements"):
            errors.append(f"{endpoint}: réponse vide")
            continue
        postgres.insert_raw("osm_nightlife", endpoint, [payload])
        return dg.MaterializeResult(
            metadata={"venues": len(payload["elements"]), "endpoint": endpoint}
        )
    raise dg.Failure(description="Tous les miroirs Overpass ont échoué :\n" + "\n".join(errors))


@dg.asset(
    key=["raw", "events_openagenda"],
    group_name="vie_nocturne",
    kinds={"python", "postgres"},
    description="Événements à venir des agendas OpenAgenda configurés (OPENAGENDA_AGENDA_UIDS).",
)
def events_openagenda(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    key, uids = openagenda_key(), openagenda_agenda_uids()
    if not key or not uids:
        raise dg.Failure(
            description=(
                "Renseigner OPENAGENDA_KEY et OPENAGENDA_AGENDA_UIDS (liste d'agendas séparés par "
                "des virgules) dans infra/.env. Clé gratuite sur openagenda.com."
            )
        )
    total = 0
    for uid in uids:
        url = f"{OPENAGENDA_API}/agendas/{uid}/events"
        after: list[Any] | None = None
        while True:
            params: dict[str, Any] = {
                "key": key,
                "size": 300,
                "detailed": 1,
                "relative[]": ["current", "upcoming"],
                "monolingual": "fr",
            }
            if after:
                params["after[]"] = after
            page = http.get_json(url, params=params)
            events = page.get("events", [])
            if events:
                public_params = {k: v for k, v in params.items() if k != "key"}
                postgres.insert_raw(
                    "events_openagenda",
                    build_url(url, public_params),  # jamais la clé API en base
                    [{"agenda_uid": uid, **page}],
                )
            total += len(events)
            after = page.get("after")
            if not events or not after:
                break
        context.log.info(f"Agenda {uid} : chargé")
    return dg.MaterializeResult(metadata={"events": total, "agendas": len(uids)})
