{#
  Réseau Vélo'v agrégé par heure. "Taux de vélos en station" = vélos garés /
  places totales : plus il est haut, moins les vélos circulent.
#}
{{ config(
    materialized='incremental',
    unique_key='hour',
    incremental_strategy='delete+insert',
    full_refresh=false
) }}

with per_snapshot as (
    select
        snapshot_id,
        snapshot_at,
        sum(available_bikes) as docked_bikes,
        sum(available_stands) as free_stands,
        count(*) filter (where available_bikes = 0) as empty_stations
    from {{ ref('stg_velov__station_status') }}
    where status = 'OPEN'
    {% if is_incremental() %}
      and snapshot_at >= (select coalesce(max(hour), '-infinity') from {{ this }})
    {% endif %}
    group by 1, 2
)

select
    date_trunc('hour', snapshot_at) as hour,
    round(avg(docked_bikes), 1) as avg_docked_bikes,
    round(avg(free_stands), 1) as avg_free_stands,
    round(avg(docked_bikes::numeric / nullif(docked_bikes + free_stands, 0)), 4) as docked_share,
    round(avg(empty_stations), 1) as avg_empty_stations,
    count(*) as n_snapshots
from per_snapshot
group by 1
