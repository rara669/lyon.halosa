-- Parcs relais du dernier référentiel.
with features as (
    select feature -> 'properties' as p, feature -> 'geometry' -> 'coordinates' as xy
    from {{ source('raw', 'tcl_park_rides') }} as r
    cross join lateral jsonb_array_elements(r.payload -> 'features') as feature
    where r.id = {{ latest_snapshot_id('tcl_park_rides') }}
)

select
    p ->> 'id' as park_ride_id,
    p ->> 'nom' as park_ride_name,
    util.try_numeric(p ->> 'capacite')::int as capacity,
    util.try_numeric(p ->> 'place_handi')::int as accessible_spaces,
    p ->> 'horaires' as opening_hours,
    coalesce((p ->> 'p_surv')::boolean, false) as is_supervised,
    -- point ou multipoint selon la couche : on prend le premier sommet
    (case when jsonb_typeof(xy -> 0) = 'array' then xy -> 0 ->> 0 else xy ->> 0 end)::float8
        as longitude,
    (case when jsonb_typeof(xy -> 0) = 'array' then xy -> 0 ->> 1 else xy ->> 1 end)::float8
        as latitude
from features
