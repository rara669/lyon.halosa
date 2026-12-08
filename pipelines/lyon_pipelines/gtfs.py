"""Chargement d'un flux GTFS (horaires théoriques) dans PostgreSQL.

Exception assumée à la convention "une réponse d'API = une ligne JSONB" :
un GTFS est un zip de CSV de plusieurs millions de lignes (stop_times). On le
charge donc en tables relationnelles `raw.gtfs_<fichier>` avec COPY (rapide,
peu de mémoire : le CSV est lu en flux, jamais entièrement en RAM).

Toutes les colonnes sont en `text` : le typage reste le travail de dbt, comme
pour le reste de la couche bronze. Seules les colonnes utiles sont gardées ;
une colonne absente du flux est simplement NULL.

stop_times.txt (~250 Mo, ~5 M lignes pour TCL) est filtré au chargement : on
garde le premier arrêt de chaque course (offre, amplitude, réseau de nuit), les
arrêts suivis en temps réel (calcul du retard réel) et TOUS les arrêts des
courses de métro et funiculaire (positions estimées des rames sur la carte
live, ~400 k lignes). Le VPS n'a pas besoin des 5 M lignes pour ces usages.
"""

import csv
import io
import zipfile
from collections.abc import Iterator

import psycopg
from psycopg import sql

# Version de la logique de chargement : la changer force un rechargement du GTFS
# même si le fichier source est identique (ex. : nouvelles lignes conservées).
LOADER_VERSION = 2

# Types de ligne GTFS dont on garde l'horaire complet : 1 = métro, 7 = funiculaire.
FULL_ROUTE_TYPES = frozenset({"1", "7"})

GTFS_COLUMNS: dict[str, list[str]] = {
    "agency": ["agency_id", "agency_name", "agency_timezone"],
    "routes": [
        "route_id",
        "agency_id",
        "route_short_name",
        "route_long_name",
        "route_type",
        "route_color",
        "route_text_color",
    ],
    "trips": ["route_id", "service_id", "trip_id", "trip_headsign", "direction_id", "shape_id"],
    "stops": [
        "stop_id",
        "stop_code",
        "stop_name",
        "stop_lat",
        "stop_lon",
        "location_type",
        "parent_station",
        "wheelchair_boarding",
    ],
    "calendar": [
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
    "calendar_dates": ["service_id", "date", "exception_type"],
    "stop_times": ["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"],
    "frequencies": ["trip_id", "start_time", "end_time", "headway_secs"],
}


def ensure_gtfs_tables(conn: psycopg.Connection) -> None:
    """Crée les tables raw.gtfs_* (vides) : dbt peut tourner même sans flux chargé."""
    conn.execute("CREATE SCHEMA IF NOT EXISTS raw")
    for name, columns in GTFS_COLUMNS.items():
        cols = sql.SQL(", ").join(sql.SQL("{} text").format(sql.Identifier(c)) for c in columns)
        conn.execute(
            sql.SQL("CREATE TABLE IF NOT EXISTS {} ({})").format(
                sql.Identifier("raw", f"gtfs_{name}"), cols
            )
        )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS raw.gtfs_feed_info (
            loaded_at timestamptz DEFAULT now(),
            sha256 text,
            size_bytes bigint,
            row_counts jsonb
        )
        """
    )
    conn.execute("ALTER TABLE raw.gtfs_feed_info ADD COLUMN IF NOT EXISTS source text")
    conn.execute("ALTER TABLE raw.gtfs_feed_info ADD COLUMN IF NOT EXISTS loader_version int")


def _rows(member: io.BufferedIOBase, columns: list[str]) -> Iterator[list[str | None]]:
    """Lit un CSV GTFS et ne renvoie que les colonnes attendues, dans l'ordre attendu."""
    reader = csv.reader(io.TextIOWrapper(member, encoding="utf-8-sig", newline=""))
    header = [h.strip() for h in next(reader, [])]
    positions = [header.index(c) if c in header else None for c in columns]
    for row in reader:
        if not row:
            continue
        yield [
            (row[p].strip() or None) if p is not None and p < len(row) else None for p in positions
        ]


def trip_ids_for_route_types(zf: zipfile.ZipFile, route_types: frozenset[str]) -> set[str]:
    """Courses (trip_id) dont la ligne est d'un des types donnés (routes.txt → trips.txt)."""
    members = {name.rsplit("/", 1)[-1]: name for name in zf.namelist()}
    if "routes.txt" not in members or "trips.txt" not in members:
        return set()
    with zf.open(members["routes.txt"]) as f:
        routes = {r[0] for r in _rows(f, ["route_id", "route_type"]) if r[1] in route_types}
    with zf.open(members["trips.txt"]) as f:
        return {r[1] for r in _rows(f, ["route_id", "trip_id"]) if r[0] in routes}


def _filtered_stop_times(
    member: io.BufferedIOBase,
    columns: list[str],
    keep_stop_ids: set[str] | None,
    keep_trip_ids: set[str] | frozenset[str] = frozenset(),
) -> Iterator[list[str | None]]:
    """Premier arrêt de chaque course + arrêts de `keep_stop_ids` + tous les arrêts
    des courses `keep_trip_ids` (keep_stop_ids None = tout garder)."""
    if keep_stop_ids is None:
        yield from _rows(member, columns)
        return
    i_trip, i_stop, i_seq = (columns.index(c) for c in ("trip_id", "stop_id", "stop_sequence"))

    def kept(row: list[str | None]) -> bool:
        return row[i_stop] in keep_stop_ids or row[i_trip] in keep_trip_ids

    first: dict[str, tuple[int, list[str | None]]] = {}
    for row in _rows(member, columns):
        try:
            seq = int(row[i_seq] or 0)
        except ValueError:
            seq = 0
        best = first.get(row[i_trip])
        if best is None or seq < best[0]:
            first[row[i_trip]] = (seq, row)
        if kept(row):
            yield row
    # premiers arrêts (sans doublon avec les lignes déjà écrites)
    for _, row in first.values():
        if not kept(row):
            yield row


def load_gtfs(
    conn: psycopg.Connection,
    zip_bytes: bytes,
    keep_stop_ids: set[str] | None = None,
    full_route_types: frozenset[str] = FULL_ROUTE_TYPES,
) -> dict[str, int]:
    """Remplace le contenu des tables raw.gtfs_* par celui du zip (transaction unique).

    `keep_stop_ids` : si fourni, stop_times est réduit aux premiers arrêts des
    courses, à ces arrêts et à l'horaire complet des lignes de `full_route_types`.
    Retourne le nombre de lignes chargées par fichier.
    """
    ensure_gtfs_tables(conn)
    counts: dict[str, int] = {}
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        # certains flux rangent les fichiers dans un sous-dossier
        members = {name.rsplit("/", 1)[-1]: name for name in zf.namelist()}
        full_trip_ids = (
            trip_ids_for_route_types(zf, full_route_types) if keep_stop_ids is not None else set()
        )
        for name, columns in GTFS_COLUMNS.items():
            table = sql.Identifier("raw", f"gtfs_{name}")
            conn.execute(sql.SQL("TRUNCATE {}").format(table))
            member_name = members.get(f"{name}.txt")
            if member_name is None:
                counts[name] = 0
                continue
            col_list = sql.SQL(", ").join(sql.Identifier(c) for c in columns)
            n = 0
            with (
                zf.open(member_name) as member,
                conn.cursor() as cur,
                cur.copy(sql.SQL("COPY {} ({}) FROM STDIN").format(table, col_list)) as copy,
            ):
                rows = (
                    _filtered_stop_times(member, columns, keep_stop_ids, full_trip_ids)
                    if name == "stop_times"
                    else _rows(member, columns)
                )
                for row in rows:
                    copy.write_row(row)
                    n += 1
            counts[name] = n
    return counts
