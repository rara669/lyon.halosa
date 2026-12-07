-- Arrêts du réseau TCL (hors lignes scolaires "Junior Direct"), rattachés à un quartier.
with stops as (
    select
        s.*,
        array(
            select code from unnest(s.line_codes) as code where code not like 'JD%'
        ) as tcl_line_codes
    from {{ ref('stg_tcl__stops') }} as s
),

rail_lines as (
    select array_agg(line_code) as codes from {{ ref('dim_tcl_lines') }} where is_rail
)

select
    s.stop_id,
    s.stop_name,
    s.tcl_line_codes as line_codes,
    s.tcl_line_codes && coalesce(r.codes, '{}') as is_rail_stop,
    s.is_accessible,
    s.has_elevator,
    s.latitude,
    s.longitude,
    z.zone_id,
    z.zone_name
from stops as s
cross join rail_lines as r
left join {{ ref('dim_zones') }} as z
    on st_contains(z.geom, st_setsrid(st_makepoint(s.longitude, s.latitude), 4326))
where cardinality(s.tcl_line_codes) > 0
