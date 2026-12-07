-- État du réseau à l'instant : courses en circulation, retard courant, ponctualité.
with latest as (
    select *
    from {{ ref('stg_tcl_rt__trip_updates') }}
    where snapshot_id = {{ latest_snapshot_id('tcl_rt_trip_updates') }}
      and is_next_stop and delay_s is not null and abs(delay_s) < 3600
)

select
    count(*) as n_trips,
    (select count(*) from {{ ref('live_tcl_vehicles') }}) as n_vehicles,
    round(avg(delay_s) / 60.0, 1) as avg_delay_min,
    round(avg((delay_s between -60 and 180)::int), 3) as on_time_share,
    count(*) filter (where delay_s > 300) as n_trips_over_5min,
    max(snapshot_at) as refreshed_at
from latest
