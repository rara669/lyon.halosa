-- Conditions actuelles de chaque snapshot qualité de l'air.
select
    r.id as snapshot_id,
    r.ingested_at,
    util.try_local_ts(c ->> 'time') as observed_at,
    util.try_numeric(c ->> 'european_aqi') as european_aqi,
    util.try_numeric(c ->> 'pm10') as pm10_ugm3,
    util.try_numeric(c ->> 'pm2_5') as pm2_5_ugm3,
    util.try_numeric(c ->> 'nitrogen_dioxide') as no2_ugm3,
    util.try_numeric(c ->> 'ozone') as o3_ugm3
from {{ source('raw', 'air_quality') }} as r
cross join lateral (select r.payload -> 'current' as c) as p
