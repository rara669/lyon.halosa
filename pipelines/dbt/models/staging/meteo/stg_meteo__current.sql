-- Conditions "actuelles" de chaque snapshot (pas de 15 min côté Open-Meteo).
select
    r.id as snapshot_id,
    r.ingested_at,
    util.try_local_ts(c ->> 'time') as observed_at,
    util.try_numeric(c ->> 'temperature_2m') as temperature_c,
    util.try_numeric(c ->> 'apparent_temperature') as apparent_temperature_c,
    util.try_numeric(c ->> 'relative_humidity_2m') as relative_humidity_pct,
    util.try_numeric(c ->> 'precipitation') as precipitation_mm,
    util.try_numeric(c ->> 'weather_code')::int as weather_code,
    util.try_numeric(c ->> 'cloud_cover') as cloud_cover_pct,
    util.try_numeric(c ->> 'wind_speed_10m') as wind_speed_kmh,
    (c ->> 'is_day') = '1' as is_day
from {{ source('raw', 'weather_forecast') }} as r
cross join lateral (select r.payload -> 'current' as c) as p
