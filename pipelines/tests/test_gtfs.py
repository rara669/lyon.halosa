import io
import zipfile

from lyon_pipelines.gtfs import GTFS_COLUMNS, _rows
from tests.gtfs_fixture import make_sample_gtfs


def _member(name: str) -> io.BufferedIOBase:
    zf = zipfile.ZipFile(io.BytesIO(make_sample_gtfs()))
    return zf.open(f"gtfs/{name}")


def test_rows_keeps_expected_columns_in_order_and_fills_missing():
    rows = list(_rows(_member("stops.txt"), GTFS_COLUMNS["stops"]))
    assert len(rows) == 1
    row = dict(zip(GTFS_COLUMNS["stops"], rows[0], strict=True))
    # le BOM UTF-8 de l'en-tête est retiré : stop_id est bien reconnu
    assert row["stop_id"] == "S_BELLECOUR"
    assert row["stop_name"] == "Bellecour"
    # colonnes absentes du fichier → None (NULL en base)
    assert row["wheelchair_boarding"] is None


def test_sample_gtfs_has_after_midnight_times():
    rows = list(_rows(_member("stop_times.txt"), GTFS_COLUMNS["stop_times"]))
    assert any(r[2].startswith("25:") for r in rows)  # service du vendredi soir


def test_filtered_stop_times_keeps_first_stops_and_watched_stops():
    from lyon_pipelines.gtfs import _filtered_stop_times

    columns = GTFS_COLUMNS["stop_times"]
    rows = list(_filtered_stop_times(_member("stop_times.txt"), columns, {"S_BELLECOUR"}))
    trips = {r[0] for r in rows}
    stops = {r[3] for r in rows}
    all_trips = {r[0] for r in _rows(_member("stop_times.txt"), columns)}
    # chaque course garde son premier arrêt, et l'arrêt suivi est conservé partout
    assert trips == all_trips
    assert "S_BELLECOUR" in stops
    # arrêts intermédiaires non suivis écartés
    assert "S_CORDELIERS" not in stops
    # pas de doublon (premier arrêt = arrêt suivi)
    assert len(rows) == len({(r[0], r[3]) for r in rows})


def test_filtered_stop_times_keeps_full_schedule_of_rail_trips():
    from lyon_pipelines.gtfs import FULL_ROUTE_TYPES, _filtered_stop_times, trip_ids_for_route_types

    zf = zipfile.ZipFile(io.BytesIO(make_sample_gtfs()))
    metro_trips = trip_ids_for_route_types(zf, FULL_ROUTE_TYPES)
    assert metro_trips and all(t.startswith("R_A_") for t in metro_trips)

    columns = GTFS_COLUMNS["stop_times"]
    rows = list(
        _filtered_stop_times(_member("stop_times.txt"), columns, {"S_BELLECOUR"}, metro_trips)
    )
    metro_rows = [r for r in rows if r[0] in metro_trips]
    bus_rows = [r for r in rows if r[0] not in metro_trips]
    # métro : les 4 arrêts de chaque course ; bus : premier arrêt seulement
    assert len(metro_rows) == 4 * len(metro_trips)
    assert {r[3] for r in bus_rows} == {"S_BUS1", "S_BUS3"}  # 1er arrêt de chaque sens
    assert len(rows) == len({(r[0], r[3]) for r in rows})
