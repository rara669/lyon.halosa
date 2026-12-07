select
    route_id,
    route_short_name as line_code,
    route_long_name as line_long_name,
    util.try_numeric(route_type)::int as route_type,
    case when route_color ~ '^[0-9A-Fa-f]{6}$' then '#' || upper(route_color) end as color_hex
from {{ source('raw', 'gtfs_routes') }}
where route_id is not null
