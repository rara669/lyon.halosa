{#
  Profil type de chaque station Vélo'v : vélos disponibles en moyenne et
  probabilité d'être vide, par type de jour et heure de la journée.
  C'est le "modèle" de la prévision : live_velov_forecast applique la variation
  habituelle entre l'heure actuelle et l'heure suivante à la situation présente.
  L'index sert à live_velov_forecast, lue à chaque visite : sans lui, PostgreSQL
  relisait toute la table deux fois par station (5 à 10 s par lecture).
#}
{{ config(indexes=[{'columns': ['day_type', 'hour_of_day', 'station_number'], 'unique': True}]) }}
with hourly as (
    select
        station_number,
        {{ day_type('hour') }} as day_type,
        extract(hour from hour at time zone 'Europe/Paris')::int as hour_of_day,
        (hour at time zone 'Europe/Paris')::date as local_date,
        avg_available_bikes,
        n_empty_snapshots::numeric / nullif(n_snapshots, 0) as empty_share
    from {{ ref('fct_velov_station_hourly') }}
    where n_snapshots >= 6  -- heure suffisamment couverte (≥ 30 min de données)
)

select
    station_number,
    day_type,
    hour_of_day,
    round(avg(avg_available_bikes), 2) as avg_bikes,
    round(avg(empty_share), 3) as empty_probability,
    count(distinct local_date) as n_days
from hourly
group by 1, 2, 3
