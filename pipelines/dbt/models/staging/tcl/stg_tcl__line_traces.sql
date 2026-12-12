-- Un tracé = une ligne dans un sens (variante). Dernier snapshot de chaque couche WFS.
{#
  Noms des terminus nettoyés : la source contient des points parasites
  (« Perrache. », « Charpennes Charles Hernu . »), des espaces doubles et parfois
  une ponctuation finale. On retire la ponctuation finale, sauf le point d'une
  abréviation (« Cité Scolaire Internat. », « Meyzieu Z.i. ») : un mot de la liste
  ci-dessous ou un mot qui contient déjà un point.
#}
{%- set abbreviations = 'Internat|Princ|Hôp|Univ|Inst|Ch|St|Ste|Av|Bd|Pl|Rte|Pte|Gal|Cial|Ctre' -%}
{%- set stop_names = [('nom_origine', 'origin_name'), ('nom_destination', 'destination_name')] -%}

with latest as (
    select distinct on (source_url) id, payload
    from {{ source('raw', 'tcl_lines') }}
    order by source_url, ingested_at desc
)

select
    feature -> 'properties' ->> 'code_trace' as trace_code,
    feature -> 'properties' ->> 'ligne' as line_code,
    -- identifiant interne de la ligne : égal au code commercial sur le réseau TCL
    -- urbain, numérique (ex. 3080 pour la 211) sur les lignes intégrées depuis
    feature -> 'properties' ->> 'code_ligne' as line_id,
    feature -> 'properties' ->> 'nom_trace' as trace_name,
    feature -> 'properties' ->> 'sens' as direction,
    feature -> 'properties' ->> 'famille_transport' as transport_family,
    feature -> 'properties' ->> 'couleur_hex' as color_hex,
    feature -> 'properties' ->> 'nom_type_ligne' as line_type,
    -- REG régulière, SCO scolaire, TAD à la demande, EVE événementielle,
    -- PRM / PRT plan de remplacement métro / tram (vide sur les lignes intégrées)
    feature -> 'properties' ->> 'code_type_ligne' as line_type_code,
    {%- for prop, alias in stop_names %}
    nullif(
        regexp_replace(
            regexp_replace(
                btrim(regexp_replace(feature -> 'properties' ->> '{{ prop }}', '\s+', ' ', 'g')),
                '\s*[,;:]+$|\s+\.$', ''
            ),
            '(?<!\m({{ abbreviations }})|\.\w{1,3})\.$', ''
        ),
        ''
    ) as {{ alias }},
    {%- endfor %}
    case
        when jsonb_typeof(feature -> 'geometry') = 'object'
            then st_setsrid(st_geomfromgeojson(feature -> 'geometry'), 4326)
    end as geom
from latest
cross join lateral jsonb_array_elements(latest.payload -> 'features') as feature
