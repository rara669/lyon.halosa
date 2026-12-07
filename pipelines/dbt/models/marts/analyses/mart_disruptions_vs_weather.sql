{#
  Perturbations TCL selon la météo. Format "long" : une ligne par
  (dimension, catégorie) pour afficher les deux analyses avec le même graphique.
#}
with hourly as (
    select d.*, w.precipitation_bucket, w.temperature_bucket, w.temperature_c
    from {{ ref('fct_tcl_disruptions_hourly') }} as d
    inner join {{ ref('fct_weather_hourly') }} as w on w.observed_at = d.hour
    where d.n_snapshots >= 10  -- heure suffisamment couverte (≥ 20 min de données)
),

by_dimension as (
    select 'précipitations' as dimension, precipitation_bucket as bucket, *
    from hourly
    union all
    select 'température' as dimension, temperature_bucket as bucket, *
    from hourly
)

select
    dimension,
    bucket,
    count(*) as n_hours,
    round(avg(avg_active_alerts), 2) as avg_active_alerts,
    round(avg(avg_lines_affected), 2) as avg_lines_affected,
    round(avg(avg_rail_alerts), 2) as avg_rail_alerts
from by_dimension
where bucket is not null
group by 1, 2
