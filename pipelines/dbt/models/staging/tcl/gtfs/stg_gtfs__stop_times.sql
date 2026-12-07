-- Les heures GTFS peuvent dépasser 24:00 ("25:10:00" = 1 h 10 le lendemain,
-- même journée de service) : on les convertit en secondes depuis minuit du jour
-- de service, sans passer par le type time.
select
    trip_id,
    stop_id,
    util.try_numeric(stop_sequence)::int as stop_sequence,
    {{ gtfs_seconds('coalesce(departure_time, arrival_time)') }} as departure_s
from {{ source('raw', 'gtfs_stop_times') }}
where trip_id is not null
