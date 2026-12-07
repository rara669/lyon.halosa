"""Petit flux GTFS fictif (2 lignes) pour tester le chargeur et les modèles dbt.

- ligne A (métro) : toutes les 10 min de 5 h à 0 h 30 en semaine ; le vendredi,
  le service continue jusqu'à 1 h 30 (heures GTFS "25:30:00") ;
- ligne 86 (bus) : toutes les 30 min de 6 h à 21 h, pas le dimanche ;
- calendar_dates : le service de semaine est retiré un jour lointain, pour
  vérifier que les exceptions sont lues sans casser les jours de référence.
"""

import csv
import io
import zipfile


def _hhmmss(seconds: int) -> str:
    return f"{seconds // 3600:02d}:{seconds % 3600 // 60:02d}:{seconds % 60:02d}"


def _csv(rows: list[list[str]]) -> str:
    buf = io.StringIO()
    csv.writer(buf, lineterminator="\n").writerows(rows)
    return buf.getvalue()


def make_sample_gtfs() -> bytes:
    routes = [
        [
            "route_id",
            "agency_id",
            "route_short_name",
            "route_long_name",
            "route_type",
            "route_color",
        ],
        ["R_A", "TCL", "A", "Perrache - Vaulx-en-Velin La Soie", "1", "E8308A"],
        ["R_86", "TCL", "86", "Bus 86", "3", "0075BF"],
    ]
    calendar = [
        [
            "service_id",
            "monday",
            "tuesday",
            "wednesday",
            "thursday",
            "friday",
            "saturday",
            "sunday",
            "start_date",
            "end_date",
        ],
        ["WEEK", "1", "1", "1", "1", "0", "0", "0", "20250101", "20291231"],
        ["FRI", "0", "0", "0", "0", "1", "0", "0", "20250101", "20291231"],
        ["SAT", "0", "0", "0", "0", "0", "1", "0", "20250101", "20291231"],
        ["SUN", "0", "0", "0", "0", "0", "0", "1", "20250101", "20291231"],
    ]
    calendar_dates = [
        ["service_id", "date", "exception_type"],
        ["WEEK", "20291224", "2"],
    ]
    trips = [["route_id", "service_id", "trip_id", "trip_headsign", "direction_id"]]
    stop_times = [["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"]]

    def add_trips(route: str, service: str, start: int, end: int, step: int, stops: list[str]):
        for direction in (0, 1):
            seq = stops if direction == 0 else list(reversed(stops))
            for t in range(start, end + 1, step):
                trip_id = f"{route}_{service}_{direction}_{t}"
                trips.append([route, service, trip_id, seq[-1], str(direction)])
                for i, stop in enumerate(seq):
                    hhmm = _hhmmss(t + i * 120)
                    stop_times.append([trip_id, hhmm, hhmm, stop, str(i + 1)])

    metro_stops = ["S_PERRACHE", "S_BELLECOUR", "S_CORDELIERS", "S_LA_SOIE"]
    bus_stops = ["S_BUS1", "S_BUS2", "S_BUS3"]
    for service in ("WEEK", "SAT", "SUN"):
        add_trips("R_A", service, 5 * 3600, 24 * 3600 + 1800, 600, metro_stops)
    add_trips("R_A", "FRI", 5 * 3600, 25 * 3600 + 1800, 600, metro_stops)
    for service in ("WEEK", "FRI", "SAT"):
        add_trips("R_86", service, 6 * 3600, 21 * 3600, 1800, bus_stops)

    files = {
        "routes.txt": _csv(routes),
        "calendar.txt": _csv(calendar),
        "calendar_dates.txt": _csv(calendar_dates),
        "trips.txt": _csv(trips),
        "stop_times.txt": _csv(stop_times),
        # BOM UTF-8 comme dans beaucoup de flux réels
        "stops.txt": "﻿stop_id,stop_name,stop_lat,stop_lon\nS_BELLECOUR,Bellecour,45.757,4.832\n",
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, content in files.items():
            zf.writestr(f"gtfs/{name}", content)  # sous-dossier : cas réel fréquent
    return buf.getvalue()
