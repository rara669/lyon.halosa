-- 2 prochains passages par (arrêt, ligne, direction) aux arrêts suivis.
with upcoming as (
    select
        p.*,
        row_number() over (
            partition by p.stop_id, p.line_code, p.direction order by p.passes_at
        ) as rank_in_direction
    from {{ ref('stg_tcl__passages') }} as p
    where p.snapshot_id = {{ latest_snapshot_id('tcl_passages') }}
      and p.passes_at >= now() - interval '1 minute'
)

select
    s.stop_name,
    u.stop_id,
    u.line_code,
    l.color_hex,
    l.mode_label,
    u.direction,
    u.passes_at,
    u.wait_label,
    u.passage_type = 'E' as is_realtime,
    u.snapshot_at as refreshed_at
from upcoming as u
left join {{ ref('dim_tcl_stops') }} as s on s.stop_id = u.stop_id
left join {{ ref('dim_tcl_lines') }} as l on l.line_code = u.line_code
where u.rank_in_direction <= 2
