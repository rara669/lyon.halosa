{#
  Qualité de l'air observée, heure par heure (même logique que fct_weather_hourly) :
  seulement le passé de chaque snapshot, la valeur chargée en dernier gagne.
  full_refresh=false : l'historique survit à la purge du brut (30 jours).
#}
{{ config(
    materialized='incremental',
    unique_key='observed_at',
    incremental_strategy='delete+insert',
    full_refresh=false
) }}

with ranked as (
    select
        *,
        row_number() over (partition by observed_at order by ingested_at desc) as rn
    from {{ ref('stg_air__hourly') }}
    where observed_at <= ingested_at
      and observed_at is not null
      and european_aqi is not null
    {% if is_incremental() %}
      and ingested_at > (select coalesce(max(loaded_at), '-infinity') from {{ this }})
    {% endif %}
)

select
    observed_at,
    european_aqi,
    {{ aqi_label('european_aqi') }} as aqi_label,
    pm10_ugm3,
    pm2_5_ugm3,
    no2_ugm3,
    o3_ugm3,
    ingested_at as loaded_at
from ranked
where rn = 1
