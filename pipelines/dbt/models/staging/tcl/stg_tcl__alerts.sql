-- Une ligne par (snapshot, alerte). Format vérifié sur la documentation du flux
-- tcl_sytral.tclalertetrafic_2 (voir README) :
--   - `n` est un rang dans la réponse, PAS un identifiant → clé calculée ;
--   - niveauseverite : plus c'est bas, plus c'est grave (20 perturbation, 30, 40) ;
--   - typeobjet = 'network' : alertes parasites (copies par ligne d'une même
--     alerte avec un titre erroné) → écartées ;
--   - fin = 2100-01-02 signifie "sans fin" → NULL.
select
    r.id as snapshot_id,
    r.ingested_at as snapshot_at,
    md5(concat_ws('|',
        v ->> 'ligne_cli', v ->> 'ligne_com', v ->> 'typeobjet', v ->> 'titre', v ->> 'debut'
    )) as alert_key,
    v ->> 'type' as alert_type,
    util.try_numeric(v ->> 'niveauseverite')::int as severity_level,
    v ->> 'typeseverite' as effect,
    v ->> 'cause' as cause,
    v ->> 'mode' as transport_mode,
    v ->> 'ligne_cli' as line_code,          -- code commercial (affiché aux voyageurs)
    v ->> 'ligne_com' as operating_line_code, -- code d'exploitation
    v ->> 'typeobjet' as object_type,         -- line / stop_point
    v ->> 'listeobjet' as object_list,
    v ->> 'titre' as title,
    v ->> 'message' as message,
    util.try_local_ts(v ->> 'debut') as starts_at,
    case
        when v ->> 'fin' like '2100-%' then null
        else util.try_local_ts(v ->> 'fin')
    end as ends_at,
    coalesce((r.payload ->> 'incomplete')::boolean, false) as is_incomplete_snapshot
from {{ source('raw', 'tcl_alerts') }} as r
cross join lateral jsonb_array_elements(r.payload -> 'values') as v
where coalesce(v ->> 'typeobjet', '') <> 'network'
