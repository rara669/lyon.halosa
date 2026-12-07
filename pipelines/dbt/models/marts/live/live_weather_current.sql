select
    c.observed_at,
    c.temperature_c,
    c.apparent_temperature_c,
    c.relative_humidity_pct,
    c.precipitation_mm,
    c.weather_code,
    w.label_fr as weather_label,
    w.emoji as weather_emoji,
    c.cloud_cover_pct,
    c.wind_speed_kmh,
    c.is_day,
    c.ingested_at as refreshed_at
from {{ ref('stg_meteo__current') }} as c
left join {{ ref('weather_codes') }} as w using (weather_code)
where c.snapshot_id = {{ latest_snapshot_id('weather_forecast') }}
