-- Mix électrique régional (RTE éCO2mix temps réel), un quart d'heure par ligne et par
-- snapshot. Le jeu pré-remplit les quarts d'heure à venir de valeurs nulles : on ne
-- garde que les mesures (consommation renseignée). Signes RTE : pompage et charge des
-- batteries négatifs (consommation), échanges négatifs = la région exporte.
select
    r.id as snapshot_id,
    r.ingested_at,
    util.try_local_ts(e ->> 'date_heure') as measured_at,
    e ->> 'libelle_region' as region,
    util.try_numeric(e ->> 'consommation') as consumption_mw,
    util.try_numeric(e ->> 'nucleaire') as nuclear_mw,
    util.try_numeric(e ->> 'hydraulique') as hydro_mw,
    util.try_numeric(e ->> 'solaire') as solar_mw,
    util.try_numeric(e ->> 'eolien') as wind_mw,
    util.try_numeric(e ->> 'thermique') as thermal_mw,
    util.try_numeric(e ->> 'bioenergies') as bioenergy_mw,
    util.try_numeric(e ->> 'pompage') as pumping_mw,
    coalesce(util.try_numeric(e ->> 'stockage_batterie'), 0)
        + coalesce(util.try_numeric(e ->> 'destockage_batterie'), 0) as battery_mw,
    util.try_numeric(e ->> 'ech_physiques') as exchanges_mw,
    util.try_numeric(e ->> 'tch_nucleaire') as nuclear_load_factor_pct
from {{ source('raw', 'eco2mix_regional') }} as r
cross join lateral jsonb_array_elements({{ json_array("r.payload -> 'results'") }}) as e
where util.try_numeric(e ->> 'consommation') is not null
