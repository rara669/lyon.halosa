-- Un tracé = une ligne dans un sens (variante). Dernier snapshot de chaque couche WFS.
with latest as (
    select distinct on (source_url) id, payload
    from {{ source('raw', 'tcl_lines') }}
    order by source_url, ingested_at desc
)

select
    feature -> 'properties' ->> 'code_trace' as trace_code,
    feature -> 'properties' ->> 'ligne' as line_code,
    feature -> 'properties' ->> 'nom_trace' as trace_name,
    feature -> 'properties' ->> 'sens' as direction,
    feature -> 'properties' ->> 'famille_transport' as transport_family,
    feature -> 'properties' ->> 'couleur_hex' as color_hex,
    feature -> 'properties' ->> 'nom_type_ligne' as line_type,
    feature -> 'properties' ->> 'nom_origine' as origin_name,
    feature -> 'properties' ->> 'nom_destination' as destination_name,
    case
        when jsonb_typeof(feature -> 'geometry') = 'object'
            then st_setsrid(st_geomfromgeojson(feature -> 'geometry'), 4326)
    end as geom
from latest
cross join lateral jsonb_array_elements(latest.payload -> 'features') as feature
