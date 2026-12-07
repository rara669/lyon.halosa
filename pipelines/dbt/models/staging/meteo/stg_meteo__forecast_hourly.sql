-- Dépivote les tableaux "colonnes" d'Open-Meteo : une ligne par (snapshot, heure).
-- Contient le passé récent (J-2) ET les prévisions (J+7) de chaque snapshot.
select
    r.id as snapshot_id,
    r.ingested_at,
    util.try_local_ts(t.value) as observed_at,
    util.try_numeric({{ json_at("h -> 'temperature_2m'", 't.idx') }}) as temperature_c,
    util.try_numeric({{ json_at("h -> 'apparent_temperature'", 't.idx') }}) as apparent_temperature_c,
    util.try_numeric({{ json_at("h -> 'relative_humidity_2m'", 't.idx') }}) as relative_humidity_pct,
    util.try_numeric({{ json_at("h -> 'precipitation'", 't.idx') }}) as precipitation_mm,
    util.try_numeric({{ json_at("h -> 'precipitation_probability'", 't.idx') }}) as precipitation_probability_pct,
    util.try_numeric({{ json_at("h -> 'snowfall'", 't.idx') }}) as snowfall_cm,
    util.try_numeric({{ json_at("h -> 'weather_code'", 't.idx') }})::int as weather_code,
    util.try_numeric({{ json_at("h -> 'cloud_cover'", 't.idx') }}) as cloud_cover_pct,
    util.try_numeric({{ json_at("h -> 'wind_speed_10m'", 't.idx') }}) as wind_speed_kmh
from {{ source('raw', 'weather_forecast') }} as r
cross join lateral (select r.payload -> 'hourly' as h) as p
cross join lateral jsonb_array_elements_text(p.h -> 'time') with ordinality as t (value, idx)
