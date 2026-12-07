-- Tous les relevés d'alertes, des deux sources, même sans aucune alerte :
-- indispensable pour compter les heures "sans perturbation" dans les analyses.
select
    'grandlyon' as source,
    r.id as snapshot_id,
    r.ingested_at as snapshot_at,
    jsonb_array_length(coalesce(r.payload -> 'values', '[]'::jsonb)) as n_alerts
from {{ source('raw', 'tcl_alerts') }} as r

union all

select
    'bus_tracker',
    r.id,
    r.ingested_at,
    jsonb_array_length(coalesce(r.payload -> 'alerts', '[]'::jsonb))
from {{ source('raw', 'tcl_rt_alerts') }} as r
