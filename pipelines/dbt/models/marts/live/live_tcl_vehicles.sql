-- Véhicules en circulation au dernier relevé GTFS-RT, avec leur retard courant.
with latest_vehicles as (
    select * from {{ ref('stg_tcl_rt__vehicles') }}
    where snapshot_id = {{ latest_snapshot_id('tcl_rt_vehicles') }}
),

latest_delays as (
    select trip_id, delay_s
    from {{ ref('stg_tcl_rt__trip_updates') }}
    where snapshot_id = {{ latest_snapshot_id('tcl_rt_trip_updates') }} and is_next_stop
)

select
    v.vehicle_id,
    v.line_code,
    l.mode_label,
    l.color_hex,
    v.direction_id,
    v.latitude,
    v.longitude,
    v.bearing,
    v.vehicle_status,
    d.delay_s,
    v.position_at,
    v.snapshot_at as refreshed_at
from latest_vehicles as v
left join latest_delays as d using (trip_id)
left join {{ ref('dim_tcl_lines') }} as l on l.line_code = v.line_code
