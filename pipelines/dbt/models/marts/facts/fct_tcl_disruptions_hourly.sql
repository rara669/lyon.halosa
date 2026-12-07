{#
  Perturbations TCL par heure : nombre moyen d'alertes actives et de lignes touchées.
  Partir des relevés (et non des alertes) permet de compter aussi les heures calmes.
  Une seule source par heure (officielle en priorité, voir int_tcl__alert_source_by_hour).
#}
{{ config(
    materialized='incremental',
    unique_key='hour',
    incremental_strategy='delete+insert',
    on_schema_change='append_new_columns',
    full_refresh=false
) }}

{% set since %}
    (select coalesce(max(hour), '-infinity') from {{ this }})
{% endset %}

with snapshots as (
    select s.source, s.snapshot_id, s.snapshot_at
    from {{ ref('stg_tcl__snapshots') }} as s
    inner join {{ ref('int_tcl__alert_source_by_hour') }} as h
        on h.hour = date_trunc('hour', s.snapshot_at) and h.source = s.source
    {% if is_incremental() %} where s.snapshot_at >= {{ since }} {% endif %}
),

active_alerts as (
    select a.source, a.snapshot_id, a.alert_key, a.line_code, a.transport_mode
    from {{ ref('int_tcl__alerts') }} as a
    where a.is_short_term  -- perturbations ponctuelles uniquement (voir int_tcl__alerts)
      and (a.starts_at is null or a.starts_at <= a.snapshot_at)
      and (a.ends_at is null or a.ends_at >= a.snapshot_at)
    {% if is_incremental() %} and a.snapshot_at >= {{ since }} {% endif %}
),

per_snapshot as (
    select
        s.source,
        s.snapshot_id,
        s.snapshot_at,
        count(a.alert_key) as n_active_alerts,
        count(distinct a.line_code) as n_lines_affected,
        count(a.alert_key) filter (
            where a.transport_mode ~* '(m[ée]tro|tram|funi)'
        ) as n_rail_alerts
    from snapshots as s
    left join active_alerts as a using (source, snapshot_id)
    group by 1, 2, 3
)

select
    date_trunc('hour', snapshot_at) as hour,
    max(source) as source,
    round(avg(n_active_alerts), 2) as avg_active_alerts,
    max(n_active_alerts) as max_active_alerts,
    round(avg(n_lines_affected), 2) as avg_lines_affected,
    round(avg(n_rail_alerts), 2) as avg_rail_alerts,
    count(*) as n_snapshots
from per_snapshot
group by 1
