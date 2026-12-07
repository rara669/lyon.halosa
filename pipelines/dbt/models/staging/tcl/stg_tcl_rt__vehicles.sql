-- Positions des véhicules (GTFS-RT bus-tracker), une ligne par (snapshot, véhicule).
select
    r.id as snapshot_id,
    r.ingested_at as snapshot_at,
    v ->> 'vehicle_id' as vehicle_id,
    v ->> 'trip_id' as trip_id,
    v ->> 'route_id' as route_id,
    rt.line_code,
    (v ->> 'direction_id')::int as direction_id,
    (v ->> 'latitude')::float8 as latitude,
    (v ->> 'longitude')::float8 as longitude,
    (v ->> 'bearing')::float8 as bearing,
    v ->> 'status' as vehicle_status,
    v ->> 'stop_id' as stop_id,
    to_timestamp((v ->> 'timestamp')::bigint) as position_at
from {{ source('raw', 'tcl_rt_vehicles') }} as r
cross join lateral jsonb_array_elements(r.payload -> 'vehicles') as v
left join {{ ref('stg_gtfs__routes') }} as rt on rt.route_id = v ->> 'route_id'
where (v ->> 'latitude')::float8 <> 0
