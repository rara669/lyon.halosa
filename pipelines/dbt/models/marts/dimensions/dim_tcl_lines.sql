-- Une ligne par ligne commerciale (A, T1, C3, 86…).
with traces as (
    select * from {{ ref('stg_tcl__line_traces') }} where line_code is not null
)

select
    line_code,
    case mode() within group (order by transport_family)
        when 'MET' then 'Métro'
        when 'FUN' then 'Funiculaire'
        when 'TRA' then 'Tramway'
        else 'Bus'
    end as mode_label,
    mode() within group (order by transport_family) in ('MET', 'FUN', 'TRA') as is_rail,
    mode() within group (order by color_hex) as color_hex,
    mode() within group (order by line_type) as line_type,
    min(origin_name) filter (where direction = 'Aller') as terminus_a,
    min(destination_name) filter (where direction = 'Aller') as terminus_b,
    count(*) as n_traces
from traces
group by line_code
