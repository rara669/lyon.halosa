{#
  Une ligne par code de ligne publié (A, T1, C3, 86, JD512…), avec sa catégorie de
  service. Le référentiel WFS mêle au réseau commercial les circuits scolaires
  Junior Direct (~590), les bus relais de travaux, les navettes d'événements et les
  lignes interurbaines intégrées au réseau (cars du Rhône, Villefranche, Tarare) :
  compter toutes les lignes donnerait ~800 « lignes de bus ». service_category
  permet de ne compter que le réseau régulier.

  - scolaire       : JD… (Junior Direct) ou type SCO
  - remplacement   : BR… (bus relais) ou plan de remplacement métro / tram
  - evenementielle : navettes d'événements (type EVE)
  - a_la_demande   : transport à la demande (type TAD)
  - interurbaine   : lignes intégrées sans type ni code TCL (identifiant interne
                     numérique ≠ code commercial, ex. 211, C202, 154)
  - reguliere      : le reste (métro, tram, funiculaire, bus urbains)
#}
with traces as (
    select * from {{ ref('stg_tcl__line_traces') }} where line_code is not null
),

lines as (
    select
        line_code,
        mode() within group (order by transport_family) as transport_family,
        mode() within group (order by color_hex) as color_hex,
        mode() within group (order by line_type) as line_type,
        mode() within group (order by line_type_code) as line_type_code,
        bool_or(line_id = line_code) as has_commercial_id,
        min(origin_name) filter (where direction = 'Aller') as terminus_a,
        min(destination_name) filter (where direction = 'Aller') as terminus_b,
        count(*) as n_traces
    from traces
    group by line_code
),

-- Nom long GTFS (« Perrache - Vaulx-en-Velin La Soie ») : repli quand le WFS n'a
-- pas de terminus (lignes intégrées, circuits scolaires). Le préfixe « A - » est retiré.
gtfs as (
    select
        line_code,
        nullif(btrim(regexp_replace(line_long_name, '^' || line_code || '\s+-\s+', '')), '')
            as line_long_name
    from {{ ref('stg_gtfs__routes') }}
)

select
    line_code,
    case transport_family
        when 'MET' then 'Métro'
        when 'FUN' then 'Funiculaire'
        when 'TRA' then 'Tramway'
        else 'Bus'
    end as mode_label,
    coalesce(transport_family in ('MET', 'FUN', 'TRA'), false) as is_rail,
    color_hex,
    line_type,
    terminus_a,
    terminus_b,
    n_traces,
    gtfs.line_long_name,
    case
        when line_code ~ '^JD' or line_type_code = 'SCO' then 'scolaire'
        when line_code ~ '^BR' or line_type_code in ('PRM', 'PRT') then 'remplacement'
        when line_type_code = 'EVE' then 'evenementielle'
        when line_type_code = 'TAD' then 'a_la_demande'
        when line_type_code is null and not has_commercial_id then 'interurbaine'
        else 'reguliere'
    end as service_category
from lines
left join gtfs using (line_code)
