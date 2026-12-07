select
    trip_id,
    route_id,
    service_id,
    trip_headsign as headsign,
    coalesce(util.try_numeric(direction_id)::int, 0) as direction_id
from {{ source('raw', 'gtfs_trips') }}
where trip_id is not null
