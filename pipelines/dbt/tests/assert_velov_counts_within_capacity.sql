{{ config(severity='warn') }}
-- Vélos + places libres ne devraient pas dépasser la capacité (tolérance : 2,
-- les stations "overflow" acceptent quelques vélos en plus).
select station_number, capacity, available_bikes, available_stands
from {{ ref('live_velov_stations') }}
where available_bikes + available_stands > capacity + 2
