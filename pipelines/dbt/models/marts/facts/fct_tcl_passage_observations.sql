{#
  Suivi de chaque course aux arrêts observés. Deux mesures complémentaires :
  - retard réel : dernière heure estimée (temps réel "E") − horaire théorique
    GTFS de la même course au même arrêt (coursetheorique = trip_id GTFS) ;
  - dérive : dernière estimation − première estimation (retard PRIS pendant le
    suivi), utilisable même quand la course est absente du GTFS.

  Incrémental : on retraite les 3 dernières heures de snapshots (une course
  reste visible ~90 min au plus), les clés concernées sont remplacées.
#}
{{ config(
    materialized='incremental',
    unique_key='observation_key',
    incremental_strategy='delete+insert',
    on_schema_change='append_new_columns',
    full_refresh=false
) }}

with passages as (
    select *
    from {{ ref('stg_tcl__passages') }}
    where scheduled_trip is not null
      and passes_at is not null
      and passage_type = 'E'  -- les "T" sont l'horaire théorique : aucune info de retard
    {% if is_incremental() %}
      and snapshot_at >= (
          select coalesce(max(last_seen_at), '-infinity') - interval '3 hours' from {{ this }}
      )
    {% endif %}
),

observed as (
    select
        md5(concat_ws('|', stop_id, line_code, direction, scheduled_trip)) as observation_key,
        stop_id,
        line_code,
        direction,
        scheduled_trip,
        min(snapshot_at) as first_seen_at,
        max(snapshot_at) as last_seen_at,
        (array_agg(passes_at order by snapshot_at))[1] as first_estimate_at,
        (array_agg(passes_at order by snapshot_at desc))[1] as last_estimate_at,
        count(*) as n_snapshots
    from passages
    group by stop_id, line_code, direction, scheduled_trip
),

with_schedule as (
    select
        o.*,
        -- horaire GTFS : secondes depuis minuit du jour de service (peut dépasser 24 h).
        -- Jour de service = celui (J ou J-1) qui rapproche l'horaire de l'estimation.
        (
            select sched
            from (
                values
                    (((o.last_estimate_at at time zone 'Europe/Paris')::date)::timestamp
                        + make_interval(secs => st.departure_s)),
                    (((o.last_estimate_at at time zone 'Europe/Paris')::date - 1)::timestamp
                        + make_interval(secs => st.departure_s))
            ) as c (local_sched)
            cross join lateral (select c.local_sched at time zone 'Europe/Paris' as sched) as x
            order by abs(extract(epoch from o.last_estimate_at - x.sched))
            limit 1
        ) as scheduled_at
    from observed as o
    left join {{ ref('stg_gtfs__stop_times') }} as st
        on st.trip_id = o.scheduled_trip and st.stop_id = o.stop_id
)

select
    observation_key,
    stop_id,
    line_code,
    direction,
    scheduled_trip,
    first_seen_at,
    last_seen_at,
    first_estimate_at,
    last_estimate_at,
    extract(epoch from last_estimate_at - first_estimate_at)::int as drift_s,
    scheduled_at,
    extract(epoch from last_estimate_at - scheduled_at)::int as delay_s,
    n_snapshots
from with_schedule
