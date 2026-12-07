{#
  Météo observée, heure par heure. Incrémental : on ne relit que les snapshots
  arrivés depuis le dernier run. Pour une même heure, la valeur chargée en
  dernier gagne (la réanalyse ERA5, plus tardive, remplace l'analyse récente).
  full_refresh=false : l'historique survit à la purge du brut.
#}
{{ config(
    materialized='incremental',
    unique_key='observed_at',
    incremental_strategy='delete+insert',
    full_refresh=false
) }}

{% set since %}
    (select coalesce(max(loaded_at), '-infinity') from {{ this }})
{% endset %}

with candidates as (
    select
        observed_at, temperature_c, apparent_temperature_c, relative_humidity_pct,
        precipitation_mm, snowfall_cm, weather_code, cloud_cover_pct, wind_speed_kmh,
        'forecast_api' as source, ingested_at
    from {{ ref('stg_meteo__forecast_hourly') }}
    where observed_at <= ingested_at  -- uniquement le passé de chaque snapshot
    {% if is_incremental() %} and ingested_at > {{ since }} {% endif %}

    union all

    select
        observed_at, temperature_c, apparent_temperature_c, relative_humidity_pct,
        precipitation_mm, snowfall_cm, weather_code, cloud_cover_pct, wind_speed_kmh,
        'archive_era5' as source, ingested_at
    from {{ ref('stg_meteo__archive_hourly') }}
    {% if is_incremental() %} where ingested_at > {{ since }} {% endif %}
),

ranked as (
    select
        *,
        row_number() over (partition by observed_at order by ingested_at desc) as rn
    from candidates
    where observed_at is not null and temperature_c is not null
)

select
    observed_at,
    temperature_c,
    apparent_temperature_c,
    relative_humidity_pct,
    precipitation_mm,
    snowfall_cm,
    weather_code,
    cloud_cover_pct,
    wind_speed_kmh,
    {{ precipitation_bucket('precipitation_mm') }} as precipitation_bucket,
    {{ temperature_bucket('temperature_c') }} as temperature_bucket,
    source,
    ingested_at as loaded_at
from ranked
where rn = 1
