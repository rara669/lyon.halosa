-- Alertes des deux sources, avec leur origine. La clé d'un relevé est (source, snapshot_id).
-- is_short_term : alerte bornée à 3 jours au plus. Les analyses de perturbations
-- n'utilisent que celles-ci : les informations de longue durée (travaux de
-- plusieurs mois, tarifs, déviations permanentes) rendraient toutes les lignes
-- "perturbées" 100 % du temps.
with unioned as (
    select 'grandlyon' as source, a.* from {{ ref('stg_tcl__alerts') }} as a
    union all
    select 'bus_tracker' as source, a.* from {{ ref('stg_tcl_rt__alerts') }} as a
)

select
    *,
    coalesce(ends_at - starts_at <= interval '3 days', false) as is_short_term
from unioned
