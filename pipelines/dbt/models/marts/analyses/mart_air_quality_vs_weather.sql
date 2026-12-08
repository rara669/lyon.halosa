{#
  La météo nettoie-t-elle l'air ? Concentrations moyennes selon le vent et la
  pluie, À HEURE DE LA JOURNÉE ÉGALE : le NO₂ suit le trafic (pics matin et
  soir) et le vent forme une partie de la journée plutôt qu'une autre — comparer
  sans tenir compte de l'heure mélangerait les deux effets (même méthode que
  mart_velov_vs_weather).
#}
with joined as (
    select
        extract(hour from a.observed_at at time zone 'Europe/Paris')::int as hour_of_day,
        case
            when w.wind_speed_kmh < 10 then 'calme (< 10 km/h)'
            when w.wind_speed_kmh < 20 then 'modéré (10–20 km/h)'
            else 'venteux (≥ 20 km/h)'
        end as wind_bucket,
        w.precipitation_bucket,
        a.european_aqi,
        a.pm2_5_ugm3,
        a.no2_ugm3
    from {{ ref('fct_air_quality_hourly') }} as a
    join {{ ref('fct_weather_hourly') }} as w using (observed_at)
),

-- Référence : moyenne de chaque heure de la journée, toutes conditions confondues.
baseline as (
    select hour_of_day, avg(european_aqi) as aqi, avg(pm2_5_ugm3) as pm25, avg(no2_ugm3) as no2
    from joined
    group by 1
)

select
    'vent' as factor,
    j.wind_bucket as bucket,
    count(*) as n_hours,
    round(avg(j.european_aqi), 1) as avg_aqi,
    round(avg(j.pm2_5_ugm3), 1) as avg_pm2_5,
    round(avg(j.no2_ugm3), 1) as avg_no2,
    -- écart à la moyenne de la même heure de la journée
    round(avg(j.european_aqi - b.aqi), 1) as aqi_vs_same_hour,
    round(avg(j.no2_ugm3 - b.no2), 1) as no2_vs_same_hour
from joined as j
join baseline as b using (hour_of_day)
group by j.wind_bucket

union all

select
    'pluie',
    j.precipitation_bucket,
    count(*),
    round(avg(j.european_aqi), 1),
    round(avg(j.pm2_5_ugm3), 1),
    round(avg(j.no2_ugm3), 1),
    round(avg(j.european_aqi - b.aqi), 1),
    round(avg(j.no2_ugm3 - b.no2), 1)
from joined as j
join baseline as b using (hour_of_day)
group by j.precipitation_bucket
