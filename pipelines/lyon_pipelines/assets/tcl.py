"""TCL — réseau de transports en commun de Lyon (data.grandlyon.com).

Open data (quotidien) : arrêts, tracés de toutes les lignes, parcs relais,
horaires théoriques GTFS (source officielle si compte, sinon miroir public ODbL).
Compte Grand Lyon requis : temps réel (2 min) — alertes trafic, prochains
passages, occupation des P+R.
Sans identifiants, ces assets échouent avec un message clair et ne sont pas
planifiés (voir definitions.py).
"""

import hashlib
import time
from typing import Any

import dagster as dg
from psycopg.types.json import Jsonb

from lyon_pipelines.config import (
    GRANDLYON_GEOSERVER,
    GRANDLYON_RDATA,
    grandlyon_auth,
    tcl_watched_stop_names,
    wfs_params,
)
from lyon_pipelines.gtfs import LOADER_VERSION, ensure_gtfs_tables, load_gtfs
from lyon_pipelines.resources import HttpClientResource, PostgresResource
from lyon_pipelines.resources.http import build_url

SYTRAL_WFS = f"{GRANDLYON_GEOSERVER}/sytral/ows"
GTFS_OFFICIAL_URL = (
    "https://download.data.grandlyon.com/files/rdata/tcl_sytral.tcltheorique/GTFS_TCL.ZIP"
)
# Repli sans compte : export GTFS du réseau TCL publié sous licence ODbL et
# référencé sur transport.data.gouv.fr (jeu « Réseau urbain TCL », ressource
# « GTFS modifié »). Lien permanent data.gouv.fr → redirige vers le fichier courant.
GTFS_PUBLIC_URL = "https://www.data.gouv.fr/api/1/datasets/r/abebedc6-28cf-4e2e-9c64-db57a40156f8"


def _require_auth() -> tuple[str, str]:
    auth = grandlyon_auth()
    if auth is None:
        raise dg.Failure(
            description=(
                "Identifiants data.grandlyon.com manquants : renseigner GRANDLYON_USER et "
                "GRANDLYON_PASSWORD dans infra/.env (compte gratuit sur data.grandlyon.com)."
            )
        )
    return auth


def _fetch_rdata_all(
    http: HttpClientResource, dataset: str, auth: tuple[str, str], page_size: int = 1000
) -> tuple[str, list[dict[str, Any]], int | None]:
    """Parcourt toutes les pages d'un jeu 'rdata' (pagination start/maxfeatures).

    Retourne aussi `nb_results`, le total annoncé par l'API, pour détecter les
    réponses tronquées (constatées sur les alertes TCL).
    """
    url = f"{GRANDLYON_RDATA}/{dataset}/all.json"
    values: list[dict[str, Any]] = []
    announced: int | None = None
    start = 1
    while True:
        page = http.get_json(
            url, params={"maxfeatures": page_size, "start": start, "compact": "false"}, auth=auth
        )
        announced = page.get("nb_results", announced)
        batch = page.get("values", [])
        values.extend(batch)
        if not page.get("next") or not batch:
            break
        start += page_size
    return url, values, announced


@dg.asset(
    key=["raw", "tcl_stops"],
    group_name="tcl",
    kinds={"python", "postgres"},
    description="Référentiel des arrêts TCL (quotidien).",
)
def tcl_stops(http: HttpClientResource, postgres: PostgresResource) -> dg.MaterializeResult:
    # Couche complète (~5 Mo/jour) : les coordonnées ne sont que dans la géométrie.
    params = wfs_params("sytral:tcl_sytral.tclarret")
    payload = http.get_json(SYTRAL_WFS, params=params)
    postgres.insert_raw("tcl_stops", build_url(SYTRAL_WFS, params), [payload])
    return dg.MaterializeResult(metadata={"stops": len(payload.get("features", []))})


@dg.asset(
    key=["raw", "tcl_lines"],
    group_name="tcl",
    kinds={"python", "postgres"},
    description="Tracés de toutes les lignes TCL : métro, funiculaire, tram et bus (~25 Mo/jour).",
)
def tcl_lines(http: HttpClientResource, postgres: PostgresResource) -> dg.MaterializeResult:
    layers = [
        "sytral:tcl_sytral.tcllignemf_2_0_0",  # métro + funiculaire
        "sytral:tcl_sytral.tcllignetram_2_0_0",  # tram
        "sytral:tcl_sytral.tcllignebus_2_0_0",  # bus (dbt simplifie les tracés pour le web)
    ]
    counts = {}
    for typename in layers:
        params = wfs_params(typename)
        payload = http.get_json(SYTRAL_WFS, params=params)
        postgres.insert_raw("tcl_lines", build_url(SYTRAL_WFS, params), [payload])
        counts[typename.split(".")[-1]] = len(payload.get("features", []))
    return dg.MaterializeResult(metadata=counts)


@dg.asset(
    key=["raw", "tcl_park_rides"],
    group_name="tcl",
    kinds={"python", "postgres"},
    description="Parcs relais TCL : capacité, places PMR, horaires (référentiel quotidien).",
)
def tcl_park_rides(http: HttpClientResource, postgres: PostgresResource) -> dg.MaterializeResult:
    params = wfs_params("sytral:tcl_sytral.tclparcrelaisst")
    payload = http.get_json(SYTRAL_WFS, params=params)
    postgres.insert_raw("tcl_park_rides", build_url(SYTRAL_WFS, params), [payload])
    return dg.MaterializeResult(metadata={"park_rides": len(payload.get("features", []))})


@dg.asset(
    key=["raw", "tcl_park_rides_live"],
    group_name="tcl",
    kinds={"python", "postgres"},
    description=(
        "Occupation temps réel des parcs relais (compte Grand Lyon). Stocké brut : la "
        "modélisation dbt sera écrite une fois le format réel observé."
    ),
)
def tcl_park_rides_live(
    http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    auth = _require_auth()
    url, values, _ = _fetch_rdata_all(http, "tcl_sytral.tclparcrelaistr", auth)
    postgres.insert_raw("tcl_park_rides_live", url, [{"values": values}])
    return dg.MaterializeResult(metadata={"park_rides": len(values)})


def _watched_stop_ids(postgres: PostgresResource) -> set[str]:
    """Identifiants des arrêts suivis (référentiel tclarret = stop_id du GTFS)."""
    with postgres.connect() as conn:
        if not conn.execute("SELECT to_regclass('raw.tcl_stops')").fetchone()[0]:
            return set()
        rows = conn.execute(
            """
            SELECT DISTINCT f -> 'properties' ->> 'id'
            FROM raw.tcl_stops r
            CROSS JOIN LATERAL jsonb_array_elements(r.payload -> 'features') f
            WHERE r.id = (SELECT max(id) FROM raw.tcl_stops)
              AND f -> 'properties' ->> 'nom' = ANY(%s)
            """,
            (tcl_watched_stop_names(),),
        ).fetchall()
    return {r[0] for r in rows}


@dg.asset(
    key=["raw", "tcl_gtfs"],
    group_name="tcl",
    kinds={"python", "postgres"},
    deps=[tcl_stops],
    description=(
        "Horaires théoriques TCL (GTFS) chargés dans raw.gtfs_*. Source officielle Grand Lyon "
        "si le compte fonctionne, sinon export public ODbL (data.gouv.fr). Rechargé seulement "
        "si le fichier a changé (SHA-256)."
    ),
)
def tcl_gtfs(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    data, source = None, None
    auth = grandlyon_auth()
    if auth:
        try:
            data, source = http.get_bytes(GTFS_OFFICIAL_URL, auth=auth), "grandlyon"
        except Exception as exc:  # noqa: BLE001 — identifiants refusés, etc. : on se replie
            context.log.warning(
                f"GTFS officiel indisponible ({exc}) : repli sur la source publique."
            )
    if data is None:
        data, source = http.get_bytes(GTFS_PUBLIC_URL), "datagouv_odbl"
    digest = hashlib.sha256(data).hexdigest()

    with postgres.connect() as conn:
        exists = conn.execute("SELECT to_regclass('raw.gtfs_feed_info')").fetchone()[0]
        if exists:
            ensure_gtfs_tables(conn)  # ajoute les colonnes récentes (loader_version)
            last = conn.execute(
                "SELECT sha256, loader_version FROM raw.gtfs_feed_info "
                "ORDER BY loaded_at DESC LIMIT 1"
            ).fetchone()
            if last and last[0] == digest and last[1] == LOADER_VERSION:
                context.log.info("GTFS inchangé depuis le dernier chargement : rien à faire.")
                return dg.MaterializeResult(
                    metadata={"changed": False, "source": source, "sha256": digest[:12]}
                )
    keep = _watched_stop_ids(postgres)
    with postgres.connect() as conn:
        counts = load_gtfs(conn, data, keep_stop_ids=keep)
        conn.execute(
            "INSERT INTO raw.gtfs_feed_info "
            "(sha256, size_bytes, row_counts, source, loader_version) "
            "VALUES (%s, %s, %s, %s, %s)",
            (digest, len(data), Jsonb(counts), source, LOADER_VERSION),
        )
    context.log.info(f"GTFS chargé depuis {source} : {counts}")
    return dg.MaterializeResult(
        metadata={
            "changed": True,
            "source": source,
            "sha256": digest[:12],
            "size_mb": round(len(data) / 1e6, 1),
            "watched_stops": len(keep),
        }
        | {f"rows_{k}": v for k, v in counts.items()}
    )


@dg.asset(
    key=["raw", "tcl_alerts"],
    group_name="tcl",
    kinds={"python", "postgres"},
    description="Alertes trafic TCL en cours (temps réel, toutes les 2 min).",
)
def tcl_alerts(http: HttpClientResource, postgres: PostgresResource) -> dg.MaterializeResult:
    auth = _require_auth()
    url, values, announced = _fetch_rdata_all(http, "tcl_sytral.tclalertetrafic_2", auth)
    incomplete = announced is not None and len(values) < announced
    if incomplete:
        # réponse tronquée : un second essai 30 s plus tard suffit en général
        time.sleep(30)
        url, values, announced = _fetch_rdata_all(http, "tcl_sytral.tclalertetrafic_2", auth)
        incomplete = announced is not None and len(values) < announced
    postgres.insert_raw(
        "tcl_alerts", url, [{"values": values, "nb_results": announced, "incomplete": incomplete}]
    )
    return dg.MaterializeResult(
        metadata={"alerts": len(values), "announced": announced, "incomplete": incomplete}
    )


@dg.asset(
    key=["raw", "tcl_passages"],
    group_name="tcl",
    kinds={"python", "postgres"},
    deps=[tcl_stops],
    description=(
        "Prochains passages aux arrêts suivis (TCL_WATCHED_STOPS). Filtré à l'ingestion : "
        "le réseau complet toutes les 2 min représenterait plusieurs Go par jour."
    ),
)
def tcl_passages(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
) -> dg.MaterializeResult:
    auth = _require_auth()
    names = tcl_watched_stop_names()
    rows = postgres.fetch_all(
        """
        SELECT DISTINCT (f -> 'properties' ->> 'id')
        FROM raw.tcl_stops r
        CROSS JOIN LATERAL jsonb_array_elements(r.payload -> 'features') f
        WHERE r.id = (SELECT max(id) FROM raw.tcl_stops)
          AND f -> 'properties' ->> 'nom' = ANY(%s)
        """,
        (names,),
    )
    watched_ids = {r[0] for r in rows}
    if not watched_ids:
        raise dg.Failure(description=f"Aucun arrêt trouvé pour {names} : lancer tcl_stops d'abord.")
    # jusqu'à ~38 000 passages aux heures de pointe : une seule grande page
    url, values, _ = _fetch_rdata_all(http, "tcl_sytral.tclpassagearret", auth, page_size=100000)
    kept = [v for v in values if str(v.get("id")) in watched_ids]
    context.log.info(f"{len(kept)} passages gardés sur {len(values)} (arrêts suivis : {names})")
    postgres.insert_raw(
        "tcl_passages",
        url,
        [{"watched_stop_ids": sorted(watched_ids), "values": kept}],
    )
    return dg.MaterializeResult(
        metadata={"passages_kept": len(kept), "passages_network": len(values)}
    )
