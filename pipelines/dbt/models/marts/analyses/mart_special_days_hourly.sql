{#
  Effet d'un jour particulier (Fête des Lumières, jour férié) sur la ville,
  heure par heure, comparé à une référence comparable :
  MÊME JOUR DE LA SEMAINE et MÊME HEURE, sur les jours ordinaires des 4 semaines
  avant et après. Comparer un samedi de Fête des Lumières à un mardi ordinaire
  n'aurait aucun sens.

  - Vélo'v : part de vélos garés en station (plus elle est basse, plus on roule).
  - TCL    : retard moyen des courses (GTFS-RT, tout le réseau).
  La référence s'enrichit avec le temps : baseline_days indique sa solidité.
#}
with special as (
    select day, kind, label from {{ ref('special_days') }}
),

velov as (
    select
        (hour at time zone 'Europe/Paris')::date as local_date,
        extract(hour from hour at time zone 'Europe/Paris')::int as hour_of_day,
        docked_share
    from {{ ref('fct_velov_network_hourly') }}
    where n_snapshots >= 6
),

tcl as (
    select
        (date_trunc('hour', last_seen_at) at time zone 'Europe/Paris')::date as local_date,
        extract(hour from last_seen_at at time zone 'Europe/Paris')::int as hour_of_day,
        avg(last_delay_s) as avg_delay_s,
        count(*) as n_trips
    from {{ ref('fct_tcl_rt_trip_delays') }}
    group by 1, 2
),

hours as (
    select
        coalesce(v.local_date, t.local_date) as local_date,
        coalesce(v.hour_of_day, t.hour_of_day) as hour_of_day,
        v.docked_share,
        t.avg_delay_s,
        t.n_trips
    from velov as v
    full join tcl as t using (local_date, hour_of_day)
),

baseline as (
    select
        s.day,
        h.hour_of_day,
        avg(h.docked_share) as docked_share,
        avg(h.avg_delay_s) as avg_delay_s,
        count(distinct h.local_date) as n_days
    from special as s
    join hours as h
        on extract(isodow from h.local_date) = extract(isodow from s.day)
        and h.local_date between s.day - 28 and s.day + 28
        and h.local_date <> s.day
    where h.local_date not in (select day from special)  -- seulement des jours ordinaires
    group by 1, 2
)

select
    s.label,
    s.kind,
    s.day,
    h.hour_of_day,
    round(h.docked_share, 4) as velov_docked_share,
    round(b.docked_share, 4) as velov_baseline_docked_share,
    round(h.avg_delay_s) as tcl_avg_delay_s,
    round(b.avg_delay_s) as tcl_baseline_delay_s,
    h.n_trips as tcl_trips,
    coalesce(b.n_days, 0) as baseline_days
from special as s
join hours as h on h.local_date = s.day
left join baseline as b on b.day = s.day and b.hour_of_day = h.hour_of_day
