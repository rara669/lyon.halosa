-- Arrêts du dernier snapshot du référentiel.
-- "desserte" = "C3:A,C3:R,T1:A" → lignes desservies (sans le sens).
with features as (
    select feature -> 'properties' as p, feature -> 'geometry' -> 'coordinates' as xy
    from {{ source('raw', 'tcl_stops') }} as r
    cross join lateral jsonb_array_elements(r.payload -> 'features') as feature
    where r.id = {{ latest_snapshot_id('tcl_stops') }}
)

select
    (p ->> 'id')::text as stop_id,
    p ->> 'nom' as stop_name,
    array(
        select distinct split_part(d, ':', 1)
        from unnest(string_to_array(p ->> 'desserte', ',')) as d
        where d <> ''
        order by 1
    ) as line_codes,
    coalesce((p ->> 'pmr')::boolean, false) as is_accessible,
    coalesce((p ->> 'ascenseur')::boolean, false) as has_elevator,
    p ->> 'commune' as commune,
    (xy ->> 0)::float8 as longitude,
    (xy ->> 1)::float8 as latitude
from features
