-- Résumé météo quotidien (historique), base des graphiques /historique/meteo.
select
    (observed_at at time zone 'Europe/Paris')::date as day,
    round(min(temperature_c), 1) as temperature_min_c,
    round(max(temperature_c), 1) as temperature_max_c,
    round(avg(temperature_c), 1) as temperature_avg_c,
    round(sum(precipitation_mm), 1) as precipitation_sum_mm,
    count(*) filter (where precipitation_mm >= 0.1) as rainy_hours,
    round(avg(wind_speed_kmh), 1) as wind_speed_avg_kmh,
    mode() within group (order by weather_code) as dominant_weather_code,
    count(*) as n_hours
from {{ ref('fct_weather_hourly') }}
group by 1
