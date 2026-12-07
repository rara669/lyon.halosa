-- Alertes GTFS-RT (bus-tracker) au même format que stg_tcl__alerts (source officielle).
-- Une alerte qui vise plusieurs lignes donne une ligne par ligne.
with alerts as (
    select r.id as snapshot_id, r.ingested_at as snapshot_at, a
    from {{ source('raw', 'tcl_rt_alerts') }} as r
    cross join lateral jsonb_array_elements(r.payload -> 'alerts') as a
),

per_route as (
    select alerts.*, route.value as route_id
    from alerts
    cross join lateral jsonb_array_elements_text(
        case when jsonb_array_length(a -> 'route_ids') > 0 then a -> 'route_ids'
             else '[null]'::jsonb end
    ) as route (value)
)

select
    p.snapshot_id,
    p.snapshot_at,
    md5(concat_ws('|', 'bus_tracker', p.a ->> 'id', p.route_id)) as alert_key,
    case p.a ->> 'effect'
        when 'NO_SERVICE' then 'Perturbation'
        when 'REDUCED_SERVICE' then 'Perturbation'
        when 'SIGNIFICANT_DELAYS' then 'Perturbation'
        when 'DETOUR' then 'Information ligne'
        else 'Information'
    end as alert_type,
    case when p.a ->> 'effect' in ('NO_SERVICE', 'REDUCED_SERVICE', 'SIGNIFICANT_DELAYS')
        then 20 end as severity_level,
    p.a ->> 'effect' as effect,
    lower(replace(p.a ->> 'cause', '_', ' ')) as cause,
    case rt.route_type when 0 then 'Tramway' when 1 then 'Métro' when 7 then 'Funiculaire'
        when 3 then 'Bus' end as transport_mode,
    rt.line_code,
    p.route_id as operating_line_code,
    case when p.route_id is null then 'stop_point' else 'line' end as object_type,
    array_to_string(array(select jsonb_array_elements_text(p.a -> 'stop_ids')), '-') as object_list,
    p.a ->> 'header' as title,
    p.a ->> 'description' as message,
    to_timestamp((p.a ->> 'start')::bigint) as starts_at,
    to_timestamp((p.a ->> 'end')::bigint) as ends_at,
    false as is_incomplete_snapshot
from per_route as p
left join {{ ref('stg_gtfs__routes') }} as rt on rt.route_id = p.route_id
