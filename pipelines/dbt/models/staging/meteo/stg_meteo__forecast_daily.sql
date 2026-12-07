select
    r.id as snapshot_id,
    r.ingested_at,
    (t.value)::date as forecast_date,
    util.try_numeric({{ json_at("d -> 'weather_code'", 't.idx') }})::int as weather_code,
    util.try_numeric({{ json_at("d -> 'temperature_2m_max'", 't.idx') }}) as temperature_max_c,
    util.try_numeric({{ json_at("d -> 'temperature_2m_min'", 't.idx') }}) as temperature_min_c,
    util.try_numeric({{ json_at("d -> 'precipitation_sum'", 't.idx') }}) as precipitation_sum_mm,
    util.try_numeric({{ json_at("d -> 'precipitation_probability_max'", 't.idx') }}) as precipitation_probability_max_pct,
    util.try_numeric({{ json_at("d -> 'wind_speed_10m_max'", 't.idx') }}) as wind_speed_max_kmh,
    util.try_local_ts({{ json_at("d -> 'sunrise'", 't.idx') }}) as sunrise_at,
    util.try_local_ts({{ json_at("d -> 'sunset'", 't.idx') }}) as sunset_at
from {{ source('raw', 'weather_forecast') }} as r
cross join lateral (select r.payload -> 'daily' as d) as p
cross join lateral jsonb_array_elements_text(p.d -> 'time') with ordinality as t (value, idx)
