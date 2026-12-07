-- Dates candidates pour chaque jour type : les 4 prochaines occurrences.
-- (Le jour type retenu sera la plus "ordinaire" des 4 : voir int_gtfs__reference_days.)
with targets (day_type, isodow, sort_order) as (
    values ('semaine', 2, 1), ('vendredi', 5, 2), ('samedi', 6, 3), ('dimanche', 7, 4)
),

today as (
    select (now() at time zone 'Europe/Paris')::date as d
)

select
    t.day_type,
    t.sort_order,
    today.d + ((t.isodow - extract(isodow from today.d)::int + 7) % 7) + 7 * w.n as candidate_date
from targets as t
cross join today
cross join generate_series(0, 3) as w (n)
