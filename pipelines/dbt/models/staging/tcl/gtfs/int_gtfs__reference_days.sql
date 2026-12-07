-- Jour de référence de chaque type : parmi les 4 prochaines occurrences, celle
-- qui a le PLUS de courses. Les jours fériés, vacances scolaires et jours
-- d'événement (ex. 8 décembre, Fête des Lumières) ont une offre réduite ou
-- atypique : la journée la plus fournie est la plus représentative.
-- (Une médiane ne suffit pas : 2 vendredis sur 4 sont fériés fin décembre.)
with trips_per_date as (
    select c.day_type, c.sort_order, c.candidate_date, count(t.trip_id) as n_trips
    from {{ ref('int_gtfs__candidate_dates') }} as c
    left join {{ ref('int_gtfs__active_services') }} as s on s.service_date = c.candidate_date
    left join {{ ref('stg_gtfs__trips') }} as t on t.service_id = s.service_id
    group by 1, 2, 3
),

ranked as (
    select
        *,
        row_number() over (partition by day_type order by n_trips desc, candidate_date) as rn
    from trips_per_date
)

select day_type, sort_order, candidate_date as service_date, n_trips
from ranked
where rn = 1
