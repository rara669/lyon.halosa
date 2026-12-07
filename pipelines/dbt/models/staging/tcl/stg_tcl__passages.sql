-- Prochains passages (jeu tcl_sytral.tclpassagearret), arrêts suivis uniquement.
-- type = 'E' (estimé temps réel) ou 'T' (théorique).
select
    r.id as snapshot_id,
    r.ingested_at as snapshot_at,
    (v ->> 'id')::text as stop_id,
    v ->> 'ligne' as line_code,
    v ->> 'direction' as direction,
    v ->> 'delaipassage' as wait_label,
    util.try_local_ts(v ->> 'heurepassage') as passes_at,
    v ->> 'type' as passage_type,
    v ->> 'coursetheorique' as scheduled_trip,
    (v ->> 'idtarretdestination')::text as destination_stop_id
from {{ source('raw', 'tcl_passages') }} as r
cross join lateral jsonb_array_elements(r.payload -> 'values') as v
