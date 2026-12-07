-- Tracés simplifiés (GeoJSON) des lignes métro / funiculaire / tram pour la carte live.
-- st_simplify réduit fortement le poids envoyé au navigateur.
select
    t.line_code,
    l.mode_label,
    l.color_hex,
    st_asgeojson(st_simplify(st_collect(t.geom), 0.00005), 6)::jsonb as geojson
from {{ ref('stg_tcl__line_traces') }} as t
inner join {{ ref('dim_tcl_lines') }} as l using (line_code)
where l.is_rail and t.geom is not null
group by t.line_code, l.mode_label, l.color_hex
