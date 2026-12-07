-- Nombre d'événements par jour (tous / vie nocturne), avec la météo du jour si connue.
with daily as (
    select
        (begins_at at time zone 'Europe/Paris')::date as day,
        count(*) as n_events,
        count(*) filter (where is_nightlife) as n_nightlife_events
    from {{ ref('fct_event_occurrences') }}
    group by 1
)

select
    d.day,
    d.n_events,
    d.n_nightlife_events,
    w.temperature_max_c,
    w.precipitation_sum_mm
from daily as d
left join {{ ref('mart_weather_daily') }} as w using (day)
