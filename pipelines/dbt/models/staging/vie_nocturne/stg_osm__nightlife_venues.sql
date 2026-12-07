-- Lieux OSM du dernier snapshot. Les "ways" (bâtiments) ont un centre calculé par Overpass.
select
    e ->> 'type' || '/' || (e ->> 'id') as osm_id,
    e -> 'tags' ->> 'amenity' as venue_type,
    nullif(e -> 'tags' ->> 'name', '') as venue_name,
    e -> 'tags' ->> 'opening_hours' as opening_hours,
    coalesce(e -> 'tags' ->> 'website', e -> 'tags' ->> 'contact:website') as website,
    coalesce((e ->> 'lat')::float8, (e -> 'center' ->> 'lat')::float8) as latitude,
    coalesce((e ->> 'lon')::float8, (e -> 'center' ->> 'lon')::float8) as longitude
from {{ source('raw', 'osm_nightlife') }} as r
cross join lateral jsonb_array_elements(r.payload -> 'elements') as e
where r.id = {{ latest_snapshot_id('osm_nightlife') }}
