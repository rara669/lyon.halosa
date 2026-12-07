{#
  Ponctualité par ligne sur 7 jours, selon deux sources :
  - grandlyon : prochains passages officiels aux arrêts suivis (retard vs GTFS,
    dérive, régularité des intervalles) ;
  - bus_tracker : retard courant de chaque course dans le flux GTFS-RT, sur
    tout le réseau (retard en fin de suivi, dérive = retard pris pendant le suivi).
  "À l'heure" = entre 1 min d'avance et 3 min de retard.
  Le site affiche la source officielle quand elle existe.
#}
with observed as (
    select *
    from {{ ref('fct_tcl_passage_observations') }}
    where last_seen_at >= now() - interval '7 days'
      and n_snapshots >= 3
),

headways as (
    select
        line_code,
        extract(epoch from last_estimate_at - lag(last_estimate_at) over (
            partition by stop_id, line_code, direction order by last_estimate_at
        )) as headway_s
    from observed
),

regularity as (
    select
        line_code,
        round((stddev_samp(headway_s) / nullif(avg(headway_s), 0))::numeric, 2) as headway_cv,
        round((avg(headway_s) / 60)::numeric, 1) as avg_observed_headway_min
    from headways
    where headway_s between 60 and 3600  -- on écarte fins de service et nuit
    group by 1
),

official as (
    select
        'grandlyon' as source,
        o.line_code,
        count(*) as n_courses,
        round(avg(o.delay_s) filter (where abs(o.delay_s) < 3600) / 60.0, 1) as avg_delay_min,
        round(
            avg((o.delay_s between -60 and 180)::int) filter (where abs(o.delay_s) < 3600), 3
        ) as on_time_share,
        round(avg(o.drift_s) / 60.0, 1) as avg_drift_min,
        r.headway_cv,
        r.avg_observed_headway_min
    from observed as o
    left join regularity as r using (line_code)
    group by o.line_code, r.headway_cv, r.avg_observed_headway_min
    having count(*) >= 20
),

realtime as (
    select
        'bus_tracker' as source,
        line_code,
        count(*) as n_courses,
        round(avg(last_delay_s) / 60.0, 1) as avg_delay_min,
        round(avg((last_delay_s between -60 and 180)::int), 3) as on_time_share,
        round(avg(last_delay_s - first_delay_s) / 60.0, 1) as avg_drift_min,
        null::numeric as headway_cv,
        null::numeric as avg_observed_headway_min
    from {{ ref('fct_tcl_rt_trip_delays') }}
    where last_seen_at >= now() - interval '7 days'
      and n_snapshots >= 2
      and abs(last_delay_s) < 3600  -- valeurs aberrantes du flux
    group by line_code
    having count(*) >= 10
)

select u.*, l.mode_label, l.color_hex
from (
    select * from official
    union all
    select * from realtime
) as u
left join {{ ref('dim_tcl_lines') }} as l using (line_code)
