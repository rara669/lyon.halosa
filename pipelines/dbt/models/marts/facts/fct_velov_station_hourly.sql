{#
  Disponibilité moyenne par station et par heure. Partitionné par jour dans
  Dagster (voir macros/time_window.sql) ; hors Dagster, on retraite la
  dernière heure déjà chargée (elle était peut-être incomplète).
#}
{{ config(
    materialized='incremental',
    unique_key=['station_number', 'hour'],
    incremental_strategy='delete+insert',
    full_refresh=false
) }}

select
    station_number,
    date_trunc('hour', snapshot_at) as hour,
    max(station_name) as station_name,
    max(capacity) as capacity,
    round(avg(available_bikes), 2) as avg_available_bikes,
    min(available_bikes) as min_available_bikes,
    round(avg(available_stands), 2) as avg_available_stands,
    count(*) filter (where available_bikes = 0) as n_empty_snapshots,
    count(*) as n_snapshots
from {{ ref('stg_velov__station_status') }}
where status = 'OPEN'
{{ time_window_filter('snapshot_at') }}
group by 1, 2
