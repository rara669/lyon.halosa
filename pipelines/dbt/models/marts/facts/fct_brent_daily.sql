{#
  Brent daté, un prix par jour ouvré, converti en euros par litre :
    €/L = (USD/baril ÷ USD pour 1 €) ÷ 158,987 L
  avec le dernier fixing BCE connu à cette date (au plus 7 jours avant : week-ends,
  jours fériés et calendriers différents des marchés pétrolier et de change).
  Incrémental : on recalcule les 45 derniers jours (corrections de l'EIA, taux de
  change arrivé après la cotation).
#}
{{ config(
    materialized='incremental',
    unique_key='price_date',
    incremental_strategy='delete+insert',
    full_refresh=false
) }}

with ranked as (
    select
        *,
        row_number() over (
            partition by price_date order by ingested_at desc, snapshot_id desc
        ) as rn
    from {{ ref('stg_fred__brent_daily') }}
    where price_date is not null and usd_per_bbl is not null
    {% if is_incremental() %}
      and price_date >= (select coalesce(max(price_date), '-infinity') - 45 from {{ this }})
    {% endif %}
)

select
    b.price_date,
    b.usd_per_bbl,
    fx.rate_date as fx_date,
    fx.usd_per_eur,
    round(b.usd_per_bbl / fx.usd_per_eur, 2) as eur_per_bbl,
    round(b.usd_per_bbl / fx.usd_per_eur / {{ litres_per_barrel() }}, 4) as eur_per_litre,
    b.ingested_at as loaded_at
from ranked as b
left join lateral (
    select f.rate_date, f.usd_per_eur
    from {{ ref('fct_fx_rates_daily') }} as f
    where f.rate_date <= b.price_date
      and f.rate_date > b.price_date - 7
      and f.usd_per_eur > 0
    order by f.rate_date desc
    limit 1
) as fx on true
where b.rn = 1
