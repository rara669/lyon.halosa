{#
  Prix à la pompe dans la Métropole de Lyon, jour par jour et par carburant : médiane,
  minimum, maximum et nombre de stations.

  Prix retenu pour une station un jour J = le prix EN VIGUEUR à la fin du jour J (sa
  dernière mise à jour avant minuit, heure de Paris), à condition que :
    - cette mise à jour ait été vue par la collecte avant la fin du jour (pas
      d'information venue du futur) ;
    - elle date de moins de `fuel_price_stale_days` jours avant la fin du jour (ou avant
      maintenant pour le jour en cours, comme live_fuel_prices) : station muette = prix
      périmé, exclu des statistiques.
  Le jour en cours est provisoire et recalculé à chaque run, comme la veille.
#}
{{ config(
    materialized='incremental',
    unique_key='daily_key',
    incremental_strategy='delete+insert',
    full_refresh=false
) }}

{% set stale_days = var('fuel_price_stale_days', 7) %}

with observations as (
    select * from {{ ref('fct_fuel_price_observations') }}
),

bounds as (
    select (min(first_seen_at) at time zone 'Europe/Paris')::date as first_day
    from observations
),

days as (
    select d::date as price_date
    from bounds
    cross join lateral generate_series(
        {% if is_incremental() %}
        greatest(
            bounds.first_day,
            (select coalesce(max(price_date) - 1, bounds.first_day) from {{ this }})
        ),
        {% else %}
        bounds.first_day,
        {% endif %}
        (now() at time zone 'Europe/Paris')::date,
        interval '1 day'
    ) as d
    where bounds.first_day is not null
),

in_effect as (
    select distinct on (d.price_date, o.station_id, o.fuel_code)
        d.price_date,
        o.station_id,
        o.fuel_code,
        o.fuel_label,
        o.price_eur_l
    from days as d
    join observations as o
        on o.price_updated_at < (d.price_date + 1)::timestamp at time zone 'Europe/Paris'
       and o.first_seen_at < (d.price_date + 1)::timestamp at time zone 'Europe/Paris'
       -- même règle que live_fuel_prices : le jour en cours se juge par rapport à maintenant
       and o.price_updated_at >= least(
               (d.price_date + 1)::timestamp at time zone 'Europe/Paris', now()
           ) - make_interval(days => {{ stale_days }})
    order by d.price_date, o.station_id, o.fuel_code, o.price_updated_at desc
)

select
    price_date || ':' || fuel_code as daily_key,
    price_date,
    fuel_code,
    max(fuel_label) as fuel_label,
    count(*) as n_stations,
    round((percentile_cont(0.5) within group (order by price_eur_l))::numeric, 3)
        as median_eur_l,
    min(price_eur_l) as min_eur_l,
    max(price_eur_l) as max_eur_l,
    round(avg(price_eur_l), 3) as avg_eur_l,
    price_date = (now() at time zone 'Europe/Paris')::date as is_provisional
from in_effect
group by price_date, fuel_code
