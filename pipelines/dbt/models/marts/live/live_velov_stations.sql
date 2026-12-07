select
    s.station_number,
    s.station_name,
    s.commune,
    s.status,
    s.capacity,
    s.available_bikes,
    s.available_ebikes,
    s.available_mechanical_bikes,
    s.available_stands,
    case
        when s.status <> 'OPEN' then 'fermée'
        when s.available_bikes = 0 then 'vide'
        when s.available_stands = 0 then 'pleine'
        else 'disponible'
    end as availability_state,
    s.latitude,
    s.longitude,
    s.station_updated_at,
    s.snapshot_at as refreshed_at
from {{ ref('stg_velov__station_status') }} as s
where s.snapshot_id = {{ latest_snapshot_id('velov_stations') }}
