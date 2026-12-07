-- Source retenue pour chaque heure : l'officielle (Grand Lyon) dès qu'elle a des
-- relevés dans l'heure, sinon le secours bus-tracker. Évite de compter deux fois
-- les mêmes alertes quand les deux sources tournent en parallèle.
select
    date_trunc('hour', snapshot_at) as hour,
    case when bool_or(source = 'grandlyon') then 'grandlyon' else 'bus_tracker' end as source
from {{ ref('stg_tcl__snapshots') }}
group by 1
