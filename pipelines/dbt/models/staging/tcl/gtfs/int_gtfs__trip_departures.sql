{#
  Une ligne par course circulant un jour de référence, avec son heure de départ
  au terminus exprimée en "heure de service" de ce jour (4 h → 28 h).

  Les courses de 0 h à 4 h du LENDEMAIN appartiennent à la nuit du jour de
  référence (un métro à 0 h 47 la nuit de vendredi à samedi est rangé dans le
  service du samedi par le GTFS) : on les rattache au jour de référence avec
  +24 h. Symétriquement, les départs avant 4 h du jour J sont ceux de la nuit
  précédente et sont exclus.
#}
{{ config(materialized='table') }}

with trip_starts as (
    select distinct on (trip_id) trip_id, departure_s
    from {{ ref('stg_gtfs__stop_times') }}
    where departure_s is not null
    order by trip_id, stop_sequence
),

trips as (
    select t.trip_id, t.service_id, t.direction_id, t.headsign, r.line_code, ts.departure_s
    from {{ ref('stg_gtfs__trips') }} as t
    inner join {{ ref('stg_gtfs__routes') }} as r on r.route_id = t.route_id
    inner join trip_starts as ts on ts.trip_id = t.trip_id
),

same_day as (
    select d.day_type, t.line_code, t.direction_id, t.headsign, t.departure_s
    from {{ ref('int_gtfs__reference_days') }} as d
    inner join {{ ref('int_gtfs__active_services') }} as s on s.service_date = d.service_date
    inner join trips as t on t.service_id = s.service_id
    where t.departure_s >= 4 * 3600
),

next_night as (
    select d.day_type, t.line_code, t.direction_id, t.headsign, t.departure_s + 86400 as departure_s
    from {{ ref('int_gtfs__reference_days') }} as d
    inner join {{ ref('int_gtfs__active_services') }} as s on s.service_date = d.service_date + 1
    inner join trips as t on t.service_id = s.service_id
    where t.departure_s < 4 * 3600
)

select * from same_day
union all
select * from next_night
