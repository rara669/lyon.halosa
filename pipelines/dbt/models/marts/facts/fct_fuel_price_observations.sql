{#
  Chaque prix affiché par une station de la Métropole, une seule fois : une ligne par
  station, carburant et heure de mise à jour déclarée par la station. Les snapshots
  (toutes les 30 min) répètent le même prix tant qu'il ne change pas : ils sont
  résumés en première et dernière observation (first_seen_at, last_seen_at).

  Incrémental : seuls les snapshots arrivés depuis le dernier run sont relus ; pour une
  observation déjà connue, on garde la première vue et on prolonge la dernière.
  full_refresh=false : l'historique des prix survit à la purge du brut (7 jours).
#}
{{ config(
    materialized='incremental',
    unique_key='observation_key',
    incremental_strategy='delete+insert',
    full_refresh=false
) }}

with candidates as (
    select
        station_id || ':' || fuel_code || ':'
            || to_char(price_updated_at at time zone 'UTC', 'YYYYMMDD"T"HH24MISS')
            as observation_key,
        *
    from {{ ref('stg_fuel__station_prices') }}
    where station_id is not null and price_updated_at is not null
    {% if is_incremental() %}
      and ingested_at > (select coalesce(max(last_seen_at), '-infinity') from {{ this }})
    {% endif %}
),

batch as (
    select
        observation_key,
        min(ingested_at) as first_seen_at,
        max(ingested_at) as last_seen_at
    from candidates
    group by observation_key
),

latest as (
    -- attributs de la station tels que vus en dernier (adresse corrigée, etc.)
    select distinct on (observation_key) *
    from candidates
    order by observation_key, ingested_at desc, snapshot_id desc
)

select
    l.observation_key,
    l.station_id,
    l.fuel_code,
    l.fuel_label,
    l.price_eur_l,
    l.price_updated_at,
    l.postal_code,
    l.city,
    l.address,
    l.latitude,
    l.longitude,
    {% if is_incremental() %}
    least(b.first_seen_at, t.first_seen_at) as first_seen_at,
    greatest(b.last_seen_at, t.last_seen_at) as last_seen_at
    {% else %}
    b.first_seen_at,
    b.last_seen_at
    {% endif %}
from latest as l
join batch as b using (observation_key)
{% if is_incremental() %}
left join {{ this }} as t using (observation_key)
{% endif %}
