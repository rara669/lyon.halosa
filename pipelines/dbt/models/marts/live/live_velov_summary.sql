select
    count(*) as n_stations,
    count(*) filter (where status = 'OPEN') as n_open_stations,
    count(*) filter (where availability_state = 'vide') as n_empty_stations,
    count(*) filter (where availability_state = 'pleine') as n_full_stations,
    coalesce(sum(available_bikes), 0) as available_bikes,
    coalesce(sum(available_ebikes), 0) as available_ebikes,
    coalesce(sum(available_stands), 0) as available_stands,
    coalesce(sum(capacity), 0) as total_capacity,
    max(refreshed_at) as refreshed_at
from {{ ref('live_velov_stations') }}
