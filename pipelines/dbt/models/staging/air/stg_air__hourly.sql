-- Qualité de l'air horaire de chaque snapshot (J-2 → J+2), typée.
-- Même dépivotage que la météo : Open-Meteo renvoie des tableaux "colonnes".
select
    r.id as snapshot_id,
    r.ingested_at,
    util.try_local_ts(t.value) as observed_at,
    util.try_numeric({{ json_at("h -> 'european_aqi'", 't.idx') }}) as european_aqi,
    util.try_numeric({{ json_at("h -> 'pm10'", 't.idx') }}) as pm10_ugm3,
    util.try_numeric({{ json_at("h -> 'pm2_5'", 't.idx') }}) as pm2_5_ugm3,
    util.try_numeric({{ json_at("h -> 'nitrogen_dioxide'", 't.idx') }}) as no2_ugm3,
    util.try_numeric({{ json_at("h -> 'ozone'", 't.idx') }}) as o3_ugm3
from {{ source('raw', 'air_quality') }} as r
cross join lateral (select r.payload -> 'hourly' as h) as p
cross join lateral jsonb_array_elements_text(p.h -> 'time') with ordinality as t (value, idx)
