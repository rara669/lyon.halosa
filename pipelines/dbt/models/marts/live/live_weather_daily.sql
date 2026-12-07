select
    d.forecast_date,
    d.weather_code,
    w.label_fr as weather_label,
    w.emoji as weather_emoji,
    d.temperature_min_c,
    d.temperature_max_c,
    d.precipitation_sum_mm,
    d.precipitation_probability_max_pct,
    d.wind_speed_max_kmh,
    d.sunrise_at,
    d.sunset_at,
    d.ingested_at as refreshed_at
from {{ ref('stg_meteo__forecast_daily') }} as d
left join {{ ref('weather_codes') }} as w using (weather_code)
where d.snapshot_id = {{ latest_snapshot_id('weather_forecast') }}
  and d.forecast_date >= (now() at time zone 'Europe/Paris')::date
