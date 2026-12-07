-- Lignes les plus perturbées sur 30 jours : part du temps avec au moins une alerte
-- active (une seule source par heure, officielle en priorité).
with snapshots as (
    select s.source, s.snapshot_id
    from {{ ref('stg_tcl__snapshots') }} as s
    inner join {{ ref('int_tcl__alert_source_by_hour') }} as h
        on h.hour = date_trunc('hour', s.snapshot_at) and h.source = s.source
    where s.snapshot_at >= now() - interval '30 days'
),

alerts as (
    select a.source, a.snapshot_id, a.line_code, a.alert_key
    from {{ ref('int_tcl__alerts') }} as a
    inner join snapshots using (source, snapshot_id)
    where a.line_code is not null
      and a.is_short_term  -- perturbations ponctuelles uniquement (voir int_tcl__alerts)
      and (a.starts_at is null or a.starts_at <= a.snapshot_at)
      and (a.ends_at is null or a.ends_at >= a.snapshot_at)
)

select
    a.line_code,
    l.mode_label,
    l.color_hex,
    round(
        count(distinct (a.source, a.snapshot_id))::numeric
        / nullif((select count(*) from snapshots), 0), 4
    ) as disrupted_share,
    count(distinct a.alert_key) as n_distinct_alerts
from alerts as a
left join {{ ref('dim_tcl_lines') }} as l using (line_code)
group by a.line_code, l.mode_label, l.color_hex
