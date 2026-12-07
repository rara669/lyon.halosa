"""TCL temps réel — source de secours sans compte : flux GTFS-RT de bus-tracker.fr.

bus-tracker.fr (projet bénévole) convertit en GTFS-RT les flux SIRI Lite publiés
par SYTRAL Mobilités. Une seule requête (~400 Ko protobuf) toutes les 2 min donne :
  - les retards de chaque course en circulation (trip updates) ;
  - la position des véhicules (vehicle positions) ;
  - les alertes trafic (service alerts).

Les données sont allégées à l'ingestion (1,4 Mo de JSON → ~200 Ko) : pour chaque
course on garde la prochaine mise à jour d'horaire (retard courant) et celles des
arrêts suivis. dbt choisit ensuite la source officielle Grand Lyon quand elle est
disponible et fraîche, et celle-ci sinon.
"""

from typing import Any

import dagster as dg
from google.transit import gtfs_realtime_pb2

from lyon_pipelines.assets.tcl import _watched_stop_ids, tcl_stops
from lyon_pipelines.resources import HttpClientResource, PostgresResource

BUS_TRACKER_FEED = "https://gtfs.bus-tracker.fr/gtfs-rt/tcl/"


def _fr(text: Any) -> str | None:
    """Texte traduit GTFS-RT → version française (ou la première disponible)."""
    translations = list(text.translation)
    for t in translations:
        if t.language in ("fr", ""):
            return t.text
    return translations[0].text if translations else None


def _stop_update(stu: Any) -> dict[str, Any]:
    event = stu.departure if stu.HasField("departure") else stu.arrival
    return {
        "stop_id": stu.stop_id,
        "stop_sequence": stu.stop_sequence,
        "delay": event.delay if event.HasField("delay") else None,
        "time": event.time or None,
    }


def slim_feed(
    feed: gtfs_realtime_pb2.FeedMessage, watched_stop_ids: set[str]
) -> dict[str, list[dict[str, Any]]]:
    """Découpe le flux en trois listes compactes (courses, véhicules, alertes)."""
    trips, vehicles, alerts = [], [], []
    for entity in feed.entity:
        if entity.HasField("trip_update"):
            tu = entity.trip_update
            updates = list(tu.stop_time_update)
            kept = updates[:1] + [u for u in updates[1:] if u.stop_id in watched_stop_ids]
            trips.append(
                {
                    "trip_id": tu.trip.trip_id,
                    "route_id": tu.trip.route_id,
                    "direction_id": tu.trip.direction_id,
                    "start_date": tu.trip.start_date,
                    "timestamp": tu.timestamp or None,
                    "updates": [_stop_update(u) for u in kept],
                }
            )
        if entity.HasField("vehicle"):
            v = entity.vehicle
            vehicles.append(
                {
                    "vehicle_id": v.vehicle.id,
                    "trip_id": v.trip.trip_id,
                    "route_id": v.trip.route_id,
                    "direction_id": v.trip.direction_id,
                    "latitude": v.position.latitude,
                    "longitude": v.position.longitude,
                    "bearing": v.position.bearing,
                    "status": gtfs_realtime_pb2.VehiclePosition.VehicleStopStatus.Name(
                        v.current_status
                    ),
                    "stop_id": v.stop_id,
                    "timestamp": v.timestamp or None,
                }
            )
        if entity.HasField("alert"):
            a = entity.alert
            period = a.active_period[0] if a.active_period else None
            alerts.append(
                {
                    "id": entity.id,
                    "start": (period.start or None) if period else None,
                    "end": (period.end or None) if period else None,
                    "route_ids": sorted({ie.route_id for ie in a.informed_entity if ie.route_id}),
                    "stop_ids": sorted({ie.stop_id for ie in a.informed_entity if ie.stop_id}),
                    "cause": gtfs_realtime_pb2.Alert.Cause.Name(a.cause),
                    "effect": gtfs_realtime_pb2.Alert.Effect.Name(a.effect),
                    "header": _fr(a.header_text),
                    "description": (_fr(a.description_text) or "")[:600] or None,
                }
            )
    return {"trips": trips, "vehicles": vehicles, "alerts": alerts}


@dg.multi_asset(
    specs=[
        dg.AssetSpec(
            ["raw", "tcl_rt_trip_updates"],
            group_name="tcl",
            kinds={"python", "postgres"},
            description="Retard courant de chaque course TCL en circulation (GTFS-RT bus-tracker).",
            deps=[tcl_stops],
        ),
        dg.AssetSpec(
            ["raw", "tcl_rt_vehicles"],
            group_name="tcl",
            kinds={"python", "postgres"},
            description="Position des véhicules TCL en circulation (GTFS-RT bus-tracker).",
        ),
        dg.AssetSpec(
            ["raw", "tcl_rt_alerts"],
            group_name="tcl",
            kinds={"python", "postgres"},
            description="Alertes trafic TCL (GTFS-RT bus-tracker), secours de la source officielle",
        ),
    ]
)
def tcl_realtime_feed(
    context: dg.AssetExecutionContext, http: HttpClientResource, postgres: PostgresResource
):
    response = http.request("GET", BUS_TRACKER_FEED)
    feed = gtfs_realtime_pb2.FeedMessage()
    feed.ParseFromString(response.content)
    parts = slim_feed(feed, _watched_stop_ids(postgres))
    header = {"feed_timestamp": feed.header.timestamp or None, "source": "bus_tracker"}
    for key, table in (
        ("trips", "tcl_rt_trip_updates"),
        ("vehicles", "tcl_rt_vehicles"),
        ("alerts", "tcl_rt_alerts"),
    ):
        postgres.insert_raw(table, BUS_TRACKER_FEED, [{**header, key: parts[key]}])
        yield dg.MaterializeResult(asset_key=["raw", table], metadata={"entities": len(parts[key])})
    context.log.info(
        f"{len(parts['trips'])} courses, {len(parts['vehicles'])} véhicules, "
        f"{len(parts['alerts'])} alertes"
    )
