-- Qualité de l'air actuelle (dernier snapshot), avec le libellé de l'indice.
select
    observed_at,
    european_aqi,
    {{ aqi_label('european_aqi') }} as aqi_label,
    pm10_ugm3,
    pm2_5_ugm3,
    no2_ugm3,
    o3_ugm3,
    ingested_at as refreshed_at
from {{ ref('stg_air__current') }}
where snapshot_id = {{ latest_snapshot_id('air_quality') }}
