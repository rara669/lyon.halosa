-- Arrondissements de Lyon + communes de la Métropole (hors Lyon, déjà découpée).
with latest as (
    select distinct on (source_url) source_url, payload
    from {{ source('raw', 'geo_zones') }}
    order by source_url, ingested_at desc
),

features as (
    select
        latest.source_url like '%adrarrond%' as is_arrondissement,
        feature -> 'properties' as p,
        feature -> 'geometry' as g
    from latest
    cross join lateral jsonb_array_elements(latest.payload -> 'features') as feature
    where jsonb_typeof(feature -> 'geometry') = 'object'
)

select
    p ->> 'insee' as zone_id,
    -- "Lyon 9" pour les arrondissements, nom complet pour les communes
    case when is_arrondissement then coalesce(p ->> 'nomreduit', p ->> 'nom') else p ->> 'nom' end
        as zone_name,
    case when is_arrondissement then 'arrondissement' else 'commune' end as zone_type,
    st_multi(st_makevalid(st_setsrid(st_geomfromgeojson(g), 4326))) as geom
from features
where is_arrondissement or p ->> 'insee' <> '69123'
