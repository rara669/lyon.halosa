{#
  Prévision à 1 h pour chaque station : situation actuelle + variation
  habituelle de la station entre cette heure et la suivante (même type de jour),
  bornée entre 0 et la capacité. Sans historique suffisant, on retombe sur
  "comme maintenant" (has_history = false). Précision : mart_velov_forecast_accuracy.
#}
with now_ctx as (
    select
        now() as now_at,
        {{ day_type('now()') }} as day_type_now,
        {{ day_type("now() + interval '1 hour'") }} as day_type_next,
        extract(hour from now() at time zone 'Europe/Paris')::int as hour_now,
        extract(hour from (now() + interval '1 hour') at time zone 'Europe/Paris')::int as hour_next
)

select
    s.station_number,
    s.station_name,
    s.commune,
    s.capacity,
    s.available_bikes,
    s.availability_state,
    s.latitude,
    s.longitude,
    p_now.avg_bikes is not null and p_next.avg_bikes is not null as has_history,
    round(greatest(0, least(
        s.capacity,
        s.available_bikes + coalesce(p_next.avg_bikes - p_now.avg_bikes, 0)
    )), 1) as predicted_bikes_1h,
    p_next.empty_probability as usual_empty_probability_1h,
    least(p_now.n_days, p_next.n_days) as history_days,
    s.refreshed_at
from {{ ref('live_velov_stations') }} as s
cross join now_ctx as c
left join {{ ref('mart_velov_station_profile') }} as p_now
    on p_now.station_number = s.station_number
    and p_now.day_type = c.day_type_now
    and p_now.hour_of_day = c.hour_now
left join {{ ref('mart_velov_station_profile') }} as p_next
    on p_next.station_number = s.station_number
    and p_next.day_type = c.day_type_next
    and p_next.hour_of_day = c.hour_next
where s.status = 'OPEN'
