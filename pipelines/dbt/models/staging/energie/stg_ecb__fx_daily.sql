-- Taux de référence BCE : dollars US pour 1 euro, un fixing par jour ouvré et par snapshot.
select
    r.id as snapshot_id,
    r.ingested_at,
    case
        when o ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$' then (o ->> 'date')::date
    end as rate_date,
    util.try_numeric(o ->> 'value') as usd_per_eur
from {{ source('raw', 'ecb_fx_rates') }} as r
cross join lateral jsonb_array_elements({{ json_array("r.payload -> 'observations'") }}) as o
