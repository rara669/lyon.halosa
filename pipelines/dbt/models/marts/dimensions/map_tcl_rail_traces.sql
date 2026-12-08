-- Tracés (non simplifiés) sur lesquels avancent les rames estimées : les
-- fractions de int_gtfs__rail_trips sont calculées sur cette géométrie exacte.
{{ config(materialized='table') }}

select
    trace_code,
    line_code,
    st_asgeojson(geom, 6)::jsonb -> 'coordinates' as coordinates
from {{ ref('int_tcl__rail_traces') }}
