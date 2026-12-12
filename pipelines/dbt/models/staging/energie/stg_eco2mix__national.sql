-- Mix électrique national (RTE éCO2mix temps réel) : production par combustible et taux
-- de CO2 officiel (g/kWh produit), au quart d'heure, par snapshot.
select
    r.id as snapshot_id,
    r.ingested_at,
    util.try_local_ts(e ->> 'date_heure') as measured_at,
    util.try_numeric(e ->> 'consommation') as consumption_mw,
    util.try_numeric(e ->> 'nucleaire') as nuclear_mw,
    util.try_numeric(e ->> 'hydraulique') as hydro_mw,
    util.try_numeric(e ->> 'solaire') as solar_mw,
    util.try_numeric(e ->> 'eolien') as wind_mw,
    util.try_numeric(e ->> 'gaz') as gas_mw,
    util.try_numeric(e ->> 'charbon') as coal_mw,
    util.try_numeric(e ->> 'fioul') as oil_mw,
    util.try_numeric(e ->> 'bioenergies') as bioenergy_mw,
    util.try_numeric(e ->> 'taux_co2') as co2_g_per_kwh
from {{ source('raw', 'eco2mix_national') }} as r
cross join lateral jsonb_array_elements({{ json_array("r.payload -> 'results'") }}) as e
where util.try_numeric(e ->> 'consommation') is not null
