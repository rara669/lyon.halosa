{#
  Retard de chaque course suivie dans le flux GTFS-RT (tout le réseau) :
  retard à la première et à la dernière observation, retard maximal.
  Incrémental : on retraite les 3 dernières heures (une course dure rarement plus).
#}
{{ config(
    materialized='incremental',
    unique_key='trip_key',
    incremental_strategy='delete+insert',
    full_refresh=false
) }}

with updates as (
    select *
    from {{ ref('stg_tcl_rt__trip_updates') }}
    where is_next_stop and delay_s is not null and line_code is not null
    {% if is_incremental() %}
      and snapshot_at >= (
          select coalesce(max(last_seen_at), '-infinity') - interval '3 hours' from {{ this }}
      )
    {% endif %}
)

select
    md5(trip_id || '|' || coalesce(start_date::text, '')) as trip_key,
    trip_id,
    start_date,
    line_code,
    direction_id,
    min(snapshot_at) as first_seen_at,
    max(snapshot_at) as last_seen_at,
    (array_agg(delay_s order by snapshot_at))[1] as first_delay_s,
    (array_agg(delay_s order by snapshot_at desc))[1] as last_delay_s,
    max(delay_s) as max_delay_s,
    count(*) as n_snapshots
from updates
group by trip_id, start_date, line_code, direction_id
