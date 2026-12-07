-- Profil journalier : part de vélos en station selon l'heure, par temps sec vs pluie.
select
    extract(hour from v.hour at time zone 'Europe/Paris')::int as hour_of_day,
    w.precipitation_bucket,
    round(avg(v.docked_share), 4) as avg_docked_share,
    round(avg(v.avg_empty_stations), 1) as avg_empty_stations,
    count(*) as n_hours
from {{ ref('fct_velov_network_hourly') }} as v
inner join {{ ref('fct_weather_hourly') }} as w on w.observed_at = v.hour
where w.precipitation_bucket in ('sec', 'pluie')
group by 1, 2
