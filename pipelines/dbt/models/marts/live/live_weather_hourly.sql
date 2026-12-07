-- Prochaines 24 h, depuis le dernier snapshot.
select
    h.observed_at as forecast_at,
    h.temperature_c,
    h.precipitation_mm,
    h.precipitation_probability_pct,
    h.weather_code,
    w.emoji as weather_emoji,
    h.wind_speed_kmh,
    h.ingested_at as refreshed_at
from {{ ref('stg_meteo__forecast_hourly') }} as h
left join {{ ref('weather_codes') }} as w using (weather_code)
where h.snapshot_id = {{ latest_snapshot_id('weather_forecast') }}
  and h.observed_at >= date_trunc('hour', now())
  and h.observed_at < now() + interval '24 hours'
