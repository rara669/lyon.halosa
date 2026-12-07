-- Une ligne par (snapshot, station).
select
    r.id as snapshot_id,
    r.ingested_at as snapshot_at,
    (f.p ->> 'number')::int as station_number,
    -- "8011 - PLACE LEBRET" → "Place Lebret"
    initcap(regexp_replace(f.p ->> 'name', '^\d+\s*-\s*', '')) as station_name,
    f.p ->> 'address' as address,
    f.p ->> 'commune' as commune,
    util.try_numeric(f.p ->> 'bike_stands')::int as capacity,
    util.try_numeric(f.p ->> 'available_bikes')::int as available_bikes,
    util.try_numeric(f.p ->> 'available_bike_stands')::int as available_stands,
    util.try_numeric(f.p -> 'total_stands' -> 'availabilities' ->> 'electricalBikes')::int as available_ebikes,
    util.try_numeric(f.p -> 'total_stands' -> 'availabilities' ->> 'mechanicalBikes')::int as available_mechanical_bikes,
    f.p ->> 'status' as status,
    f.p ->> 'availability' as availability_color,
    util.try_local_ts(f.p ->> 'last_update') as station_updated_at,
    util.try_numeric(f.p ->> 'lat')::float8 as latitude,
    util.try_numeric(f.p ->> 'lng')::float8 as longitude
from {{ source('raw', 'velov_stations') }} as r
cross join lateral (
    select feature -> 'properties' as p
    from jsonb_array_elements(r.payload -> 'features') as feature
) as f
