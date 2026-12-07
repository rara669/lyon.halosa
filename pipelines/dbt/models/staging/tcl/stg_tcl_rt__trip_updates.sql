-- Une ligne par (snapshot, course, mise à jour d'arrêt) du flux GTFS-RT bus-tracker.
-- is_next_stop = la prochaine mise à jour de la course : son retard est le
-- "retard courant" de la course à cet instant.
select
    r.id as snapshot_id,
    r.ingested_at as snapshot_at,
    to_timestamp((r.payload ->> 'feed_timestamp')::bigint) as feed_at,
    t ->> 'trip_id' as trip_id,
    t ->> 'route_id' as route_id,
    rt.line_code,
    (t ->> 'direction_id')::int as direction_id,
    to_date(t ->> 'start_date', 'YYYYMMDD') as start_date,
    u.value ->> 'stop_id' as stop_id,
    (u.value ->> 'stop_sequence')::int as stop_sequence,
    (u.value ->> 'delay')::int as delay_s,
    to_timestamp((u.value ->> 'time')::bigint) as expected_at,
    u.ordinality = 1 as is_next_stop
from {{ source('raw', 'tcl_rt_trip_updates') }} as r
cross join lateral jsonb_array_elements(r.payload -> 'trips') as t
cross join lateral jsonb_array_elements(t -> 'updates') with ordinality as u (value, ordinality)
left join {{ ref('stg_gtfs__routes') }} as rt on rt.route_id = t ->> 'route_id'
