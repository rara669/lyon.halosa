{#
  Mix électrique d'Auvergne-Rhône-Alpes, quart d'heure par quart d'heure (RTE éCO2mix).
  Pour un même quart d'heure, la valeur chargée en dernier gagne (RTE corrige les
  quarts d'heure récents ; la collecte relit les 3 dernières heures).
  Incrémental : on recalcule les 6 dernières heures déjà connues, ce qui rattrape les
  corrections et le taux de CO2 national arrivé après le régional.
  full_refresh=false : l'historique survit à la purge du brut (14 jours).
#}
{{ config(
    materialized='incremental',
    unique_key='measured_at',
    incremental_strategy='delete+insert',
    full_refresh=false
) }}

{% set since %}
    (select coalesce(max(measured_at), '-infinity') - interval '6 hours' from {{ this }})
{% endset %}

with regional as (
    select
        *,
        row_number() over (
            partition by measured_at order by ingested_at desc, snapshot_id desc
        ) as rn
    from {{ ref('stg_eco2mix__regional') }}
    where measured_at is not null
    {% if is_incremental() %} and measured_at >= {{ since }} {% endif %}
),

national as (
    select *
    from {{ ref('int_eco2mix__national_factor') }}
    {% if is_incremental() %} where measured_at >= {{ since }} {% endif %}
)

select
    {{ power_mix_columns('r', 'n') }},
    r.nuclear_load_factor_pct,
    r.ingested_at as loaded_at
from regional as r
left join national as n on n.measured_at = r.measured_at
where r.rn = 1
