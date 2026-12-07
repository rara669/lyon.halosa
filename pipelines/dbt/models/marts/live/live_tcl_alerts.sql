-- Alertes actives du dernier relevé de la source préférée : officielle si elle a
-- moins de 15 min, sinon le secours bus-tracker.
with latest as (
    select source, snapshot_id
    from {{ ref('stg_tcl__snapshots') }}
    order by (source = 'grandlyon' and snapshot_at > now() - interval '15 minutes') desc,
             snapshot_at desc
    limit 1
)

select
    a.source,
    a.alert_key,
    a.alert_type,
    a.severity_level,
    a.cause,
    a.transport_mode,
    a.line_code,
    a.operating_line_code,
    l.color_hex,
    l.mode_label,
    a.title,
    a.message,
    a.starts_at,
    a.ends_at,
    a.is_short_term,
    a.snapshot_at as refreshed_at
from {{ ref('int_tcl__alerts') }} as a
inner join latest on latest.source = a.source and latest.snapshot_id = a.snapshot_id
left join {{ ref('dim_tcl_lines') }} as l on l.line_code = a.line_code
where (a.starts_at is null or a.starts_at <= now())
  and (a.ends_at is null or a.ends_at >= now())
