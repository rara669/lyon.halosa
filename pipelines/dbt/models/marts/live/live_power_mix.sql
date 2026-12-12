{#
  Mix électrique régional actuel : le dernier quart d'heure mesuré par RTE, lu dans les
  snapshots des dernières 24 h (le dernier snapshot peut être vide si RTE n'a rien
  publié de neuf depuis le passage précédent). Une ligne, ou aucune.
  data_age_minutes : âge de la MESURE (RTE publie avec ~15 à 60 min de décalage).
#}
with recent as (
    select
        *,
        row_number() over (
            partition by measured_at order by ingested_at desc, snapshot_id desc
        ) as rn
    from {{ ref('stg_eco2mix__regional') }}
    where ingested_at > now() - interval '24 hours'
      and measured_at is not null
),

latest as (
    select * from recent where rn = 1 order by measured_at desc limit 1
),

national as (
    select f.*
    from {{ ref('int_eco2mix__national_factor') }} as f
    join latest on f.measured_at = latest.measured_at
)

select
    {{ power_mix_columns('r', 'n') }},
    round(extract(epoch from now() - r.measured_at) / 60, 0) as data_age_minutes,
    r.ingested_at as refreshed_at
from latest as r
left join national as n on n.measured_at = r.measured_at
