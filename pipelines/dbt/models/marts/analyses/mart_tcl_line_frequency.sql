-- Offre théorique : départs par heure et intervalle moyen, par ligne et type de jour.
-- Moyenne des deux sens (une ligne à 10 départs/h dans chaque sens = 10, pas 20).
with per_direction as (
    select
        line_code,
        day_type,
        direction_id,
        departure_s / 3600 as service_hour,  -- 24, 25… = après minuit
        count(*) as n_departures
    from {{ ref('int_gtfs__trip_departures') }}
    group by 1, 2, 3, 4
)

select
    line_code,
    day_type,
    service_hour,
    round(avg(n_departures), 1) as departures_per_hour,
    round(60.0 / nullif(avg(n_departures), 0), 1) as avg_headway_min
from per_direction
group by 1, 2, 3
