{#
  Effet de la météo sur l'usage des Vélo'v.

  Piège classique : il pleut plus souvent la nuit… où personne ne roule de toute
  façon. Comparer "heures de pluie" vs "heures sèches" brutes mélangerait donc
  météo et heure de la journée. On compare plutôt, POUR UNE MÊME HEURE DE LA
  JOURNÉE (et même type de jour), la part de vélos garés par temps de pluie vs
  par temps sec, puis on moyenne ces écarts (pondérés par le nombre d'heures).
#}
with hourly as (
    select
        v.hour,
        extract(hour from v.hour at time zone 'Europe/Paris')::int as hour_of_day,
        extract(isodow from v.hour at time zone 'Europe/Paris') >= 6 as is_weekend,
        v.docked_share,
        w.precipitation_bucket,
        w.temperature_bucket
    from {{ ref('fct_velov_network_hourly') }} as v
    inner join {{ ref('fct_weather_hourly') }} as w on w.observed_at = v.hour
    where v.n_snapshots >= 6  -- heure suffisamment couverte (≥ 30 min de données)
),

baseline as (
    select hour_of_day, is_weekend, avg(docked_share) as dry_docked_share, count(*) as dry_hours
    from hourly
    where precipitation_bucket = 'sec'
    group by 1, 2
),

by_condition as (
    select
        h.precipitation_bucket,
        h.hour_of_day,
        h.is_weekend,
        avg(h.docked_share) as docked_share,
        count(*) as n_hours
    from hourly as h
    group by 1, 2, 3
)

select
    c.precipitation_bucket,
    sum(c.n_hours) as n_hours,
    round(sum(c.docked_share * c.n_hours) / sum(c.n_hours), 4) as avg_docked_share,
    -- écart en points de % vs temps sec, à heure et type de jour égaux
    round(
        100 * sum((c.docked_share - b.dry_docked_share) * c.n_hours) / sum(c.n_hours), 2
    ) as docked_share_delta_pts,
    count(distinct (c.hour_of_day, c.is_weekend)) as n_comparable_slots
from by_condition as c
inner join baseline as b using (hour_of_day, is_weekend)
group by c.precipitation_bucket
