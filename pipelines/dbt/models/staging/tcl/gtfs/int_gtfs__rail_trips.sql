{#
  Une ligne par course de métro / funiculaire du GTFS, avec son horaire projeté
  sur le tracé de la ligne : [[secondes depuis minuit, fraction du tracé, arrêt], …].

  Le GTFS TCL ne publie qu'une partie des stations (ex. 7 sur 14 pour la ligne A) :
  interpoler en ligne droite entre deux arrêts couperait à travers la ville. On
  place donc chaque arrêt sur le tracé (st_linelocatepoint) et la rame avance le
  long du tracé. Pour chaque course, on retient le tracé du bon sens (fraction
  croissante du premier au dernier arrêt) le plus proche de ses arrêts.

  Recalculé une fois par jour (le GTFS change rarement) : la vue live n'a plus
  qu'à filtrer les courses en circulation.
#}
{{ config(materialized='table', indexes=[{'columns': ['service_id']}]) }}

with rail_routes as (
    select route_id, line_code
    from {{ ref('stg_gtfs__routes') }}
    where route_type in (1, 7)  -- 1 = métro, 7 = funiculaire
),

stops as (
    select
        stop_id,
        stop_name,
        st_setsrid(st_makepoint(stop_lon::float, stop_lat::float), 4326) as geom
    from {{ source('raw', 'gtfs_stops') }}
    where util.try_numeric(stop_lat) is not null and util.try_numeric(stop_lon) is not null
),

stop_times as (
    select
        t.trip_id, t.service_id, t.headsign, r.line_code,
        st.stop_sequence, st.departure_s, s.stop_name, s.geom
    from {{ ref('stg_gtfs__trips') }} as t
    inner join rail_routes as r using (route_id)
    inner join {{ ref('stg_gtfs__stop_times') }} as st using (trip_id)
    inner join stops as s using (stop_id)
    where st.departure_s is not null
),

trip_ends as (
    select
        trip_id, line_code,
        (array_agg(geom order by stop_sequence))[1] as first_geom,
        (array_agg(geom order by stop_sequence desc))[1] as last_geom
    from stop_times
    group by trip_id, line_code
    having count(*) >= 2  -- une course à un seul arrêt ne se positionne pas
),

trip_trace as (
    select e.trip_id, best.trace_code
    from trip_ends as e
    cross join lateral (
        select tr.trace_code
        from {{ ref('int_tcl__rail_traces') }} as tr
        where tr.line_code = e.line_code
          and st_linelocatepoint(tr.geom, e.last_geom) > st_linelocatepoint(tr.geom, e.first_geom)
        order by st_distance(tr.geom, e.first_geom) + st_distance(tr.geom, e.last_geom)
        limit 1
    ) as best
),

located as (
    select
        st.trip_id, st.service_id, st.headsign, st.line_code, tt.trace_code,
        st.stop_sequence, st.departure_s, st.stop_name,
        round(st_linelocatepoint(tr.geom, st.geom)::numeric, 5) as frac
    from stop_times as st
    inner join trip_trace as tt using (trip_id)
    inner join {{ ref('int_tcl__rail_traces') }} as tr using (trace_code)
)

select
    trip_id,
    service_id,
    line_code,
    headsign,
    trace_code,
    min(departure_s) as start_s,
    max(departure_s) as end_s,
    jsonb_agg(jsonb_build_array(departure_s, frac, stop_name) order by stop_sequence) as schedule
from located
group by trip_id, service_id, line_code, headsign, trace_code
