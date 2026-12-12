{#
  Prix à la pompe actuels de chaque station de la Métropole (dernier snapshot), avec
  l'heure de mise à jour déclarée PAR LA STATION et son âge. Un prix qui n'a pas été
  mis à jour depuis `fuel_price_stale_days` jours est signalé périmé et exclu du
  classement (price_rank = 1 pour la station la moins chère, par carburant).
#}
{% set stale_days = var('fuel_price_stale_days', 7) %}

with latest as (
    select
        *,
        price_updated_at < ingested_at - make_interval(days => {{ stale_days }}) as is_stale
    from {{ ref('stg_fuel__station_prices') }}
    where snapshot_id = {{ latest_snapshot_id('fuel_prices_lyon') }}
)

select
    station_id || ':' || fuel_code as station_fuel_key,
    station_id,
    city,
    postal_code,
    address,
    latitude,
    longitude,
    fuel_code,
    fuel_label,
    fuel_order,
    price_eur_l,
    price_updated_at,
    round(extract(epoch from ingested_at - price_updated_at) / 3600, 1) as price_age_hours,
    coalesce(is_stale, true) as is_stale,
    case
        when not coalesce(is_stale, true)
            then rank() over (partition by fuel_code, coalesce(is_stale, true) order by price_eur_l)
    end as price_rank,
    ingested_at as refreshed_at
from latest
