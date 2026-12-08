{#
  À quelle heure le réseau TCL dérape-t-il ? Retard absolu (vs horaire GTFS)
  de chaque course en fin de suivi, par mode, type de jour et heure de passage,
  sur 14 jours. "À l'heure" = entre 1 min d'avance et 3 min de retard (même
  définition que mart_tcl_punctuality_by_line).
#}
select
    {{ day_type('d.last_seen_at') }} as day_type,
    extract(hour from d.last_seen_at at time zone 'Europe/Paris')::int as hour_of_day,
    coalesce(l.mode_label, 'Bus') as mode_label,
    count(*) as n_trips,
    round(avg(d.last_delay_s)) as avg_delay_s,
    round(percentile_cont(0.9) within group (order by d.last_delay_s)::numeric) as p90_delay_s,
    round(avg((d.last_delay_s between -60 and 180)::int), 4) as on_time_share
from {{ ref('fct_tcl_rt_trip_delays') }} as d
left join {{ ref('dim_tcl_lines') }} as l using (line_code)
where d.last_seen_at >= now() - interval '14 days'
group by 1, 2, 3
