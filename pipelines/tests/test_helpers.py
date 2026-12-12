from datetime import date

from lyon_pipelines.assets.meteo import ARCHIVE_CHUNK_DAYS, ARCHIVE_LAG_DAYS, _archive_ranges
from lyon_pipelines.assets.nightlife import (
    OVERPASS_CLIENT_TIMEOUT_S,
    OVERPASS_SERVER_TIMEOUT_S,
    overpass_query,
)
from lyon_pipelines.config import wfs_params
from lyon_pipelines.resources.http import build_url


def test_archive_first_load_covers_one_year_in_chunks():
    today = date(2026, 12, 7)
    ranges = _archive_ranges(None, today)
    assert ranges[0][0] == date(2025, 12, 7)
    assert ranges[-1][1] == date(2026, 12, 1)  # today - ARCHIVE_LAG_DAYS
    assert all((end - start).days < ARCHIVE_CHUNK_DAYS for start, end in ranges)
    # tranches contiguës, sans trou ni recouvrement
    for (_, prev_end), (next_start, _) in zip(ranges, ranges[1:], strict=False):
        assert (next_start - prev_end).days == 1


def test_archive_incremental_and_up_to_date():
    today = date(2026, 12, 7)
    assert _archive_ranges(date(2026, 11, 28), today) == [(date(2026, 11, 29), date(2026, 12, 1))]
    last = date.fromordinal(today.toordinal() - ARCHIVE_LAG_DAYS)
    assert _archive_ranges(last, today) == []


def test_wfs_params_and_url():
    params = wfs_params("sytral:tcl_sytral.tclarret", ["id", "nom"])
    assert params["propertyName"] == "id,nom"
    assert params["SRSNAME"] == "EPSG:4326"
    assert "typename=sytral%3Atcl_sytral.tclarret" in build_url("https://x/ows", params)


def test_overpass_query_targets_nightlife_amenities():
    query = overpass_query()
    assert "nightclub|bar|pub" in query
    assert query.startswith("[out:json]")


def test_overpass_client_outlasts_server_timeout():
    # sinon le client abandonne une requête qu'Overpass est encore en droit de servir
    assert f"[timeout:{OVERPASS_SERVER_TIMEOUT_S}]" in overpass_query()
    assert OVERPASS_CLIENT_TIMEOUT_S > OVERPASS_SERVER_TIMEOUT_S


def test_empty_env_var_falls_back_to_default(monkeypatch):
    from lyon_pipelines.config import tcl_watched_stop_names

    monkeypatch.setenv("TCL_WATCHED_STOPS", "")
    assert "Bellecour" in tcl_watched_stop_names()
    monkeypatch.setenv("TCL_WATCHED_STOPS", "Perrache, Jean Macé")
    assert tcl_watched_stop_names() == ["Perrache", "Jean Macé"]


def test_slim_feed_keeps_next_stop_and_watched_stops():
    from google.transit import gtfs_realtime_pb2

    from lyon_pipelines.assets.tcl_realtime import slim_feed

    feed = gtfs_realtime_pb2.FeedMessage()
    feed.header.gtfs_realtime_version = "2.0"
    tu = feed.entity.add(id="t1").trip_update
    tu.trip.trip_id, tu.trip.route_id = "trip-1", "A"
    for seq, stop, delay in ((5, "S1", 120), (6, "S2", 150), (7, "WATCHED", 180)):
        stu = tu.stop_time_update.add(stop_sequence=seq, stop_id=stop)
        stu.departure.delay = delay
    alert = feed.entity.add(id="a1").alert
    alert.informed_entity.add(route_id="A")
    alert.header_text.translation.add(text="Déviée", language="fr")

    parts = slim_feed(feed, {"WATCHED"})
    updates = parts["trips"][0]["updates"]
    # prochaine mise à jour (retard courant) + arrêt suivi, pas les autres
    assert [u["stop_id"] for u in updates] == ["S1", "WATCHED"]
    assert updates[0]["delay"] == 120
    assert parts["alerts"][0]["route_ids"] == ["A"]
    assert parts["alerts"][0]["header"] == "Déviée"
