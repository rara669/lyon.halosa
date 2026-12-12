{#
  Taux de référence BCE EUR/USD, un par jour ouvré (le dernier chargé gagne).
  usd_per_eur = dollars pour 1 euro (cotation BCE) ; un prix en dollars se convertit
  en euros en le DIVISANT par ce taux.
#}
{{ config(
    materialized='incremental',
    unique_key='rate_date',
    incremental_strategy='delete+insert',
    full_refresh=false
) }}

with ranked as (
    select
        *,
        row_number() over (
            partition by rate_date order by ingested_at desc, snapshot_id desc
        ) as rn
    from {{ ref('stg_ecb__fx_daily') }}
    where rate_date is not null and usd_per_eur is not null
    {% if is_incremental() %}
      and ingested_at > (select coalesce(max(loaded_at), '-infinity') from {{ this }})
    {% endif %}
)

select
    rate_date,
    usd_per_eur,
    round(1 / nullif(usd_per_eur, 0), 6) as eur_per_usd,
    ingested_at as loaded_at
from ranked
where rn = 1
