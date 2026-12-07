-- Tracés de TOUTES les lignes (bus compris) pour la carte du réseau.
-- Simplification plus forte pour les bus (~20 m) que pour métro/tram (~5 m) :
-- c'est ce qui garde la carte légère côté navigateur.
select
    t.line_code,
    l.mode_label,
    l.color_hex,
    l.is_rail,
    l.terminus_a,
    l.terminus_b,
    st_asgeojson(
        st_simplify(st_collect(t.geom), case when l.is_rail then 0.00005 else 0.0002 end),
        5
    )::jsonb as geojson
from {{ ref('stg_tcl__line_traces') }} as t
inner join {{ ref('dim_tcl_lines') }} as l using (line_code)
where t.geom is not null
  -- un seul sens suffit pour dessiner la ligne (l'autre est quasi identique)
  and (t.direction = 'Aller' or t.direction is null)
group by t.line_code, l.mode_label, l.color_hex, l.is_rail, l.terminus_a, l.terminus_b
