-- Tracés des lignes de métro et funiculaire, un LINESTRING par sens.
-- Sert de "rail" aux rames estimées : leur position est une fraction (0 → 1)
-- de la longueur de ce tracé, interpolée dans le navigateur.
{{ config(materialized='table') }}

select
    trace_code,
    line_code,
    direction,
    st_linemerge(geom) as geom
from {{ ref('stg_tcl__line_traces') }}
where line_code in ('A', 'B', 'C', 'D', 'F1', 'F2')
  and geom is not null
  and geometrytype(st_linemerge(geom)) = 'LINESTRING'
