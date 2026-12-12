-- Mix électrique régional, jour par jour (heure de Paris) : énergie par filière (MWh =
-- MW moyens × 0,25 h par quart d'heure), part bas carbone et renouvelable, solde des
-- échanges et intensité carbone estimée (moyenne pondérée par la production).
-- is_complete : au moins 92 quarts d'heure (jour de changement d'heure compris).
select
    (measured_at at time zone 'Europe/Paris')::date as day,
    count(*) as n_quarter_hours,
    count(*) >= 92 as is_complete,
    round(sum(consumption_mw) * 0.25) as consumption_mwh,
    round(sum(production_mw) * 0.25) as production_mwh,
    round(sum(nuclear_mw) * 0.25) as nuclear_mwh,
    round(sum(hydro_mw) * 0.25) as hydro_mwh,
    round(sum(solar_mw) * 0.25) as solar_mwh,
    round(sum(wind_mw) * 0.25) as wind_mwh,
    round(sum(thermal_mw) * 0.25) as thermal_mwh,
    round(sum(bioenergy_mw) * 0.25) as bioenergy_mwh,
    round(sum(exchanges_mw) * 0.25) as net_imports_mwh,
    round(
        sum(production_mw * low_carbon_share) / nullif(sum(production_mw), 0), 4
    ) as low_carbon_share,
    round(
        sum(production_mw * renewable_share) / nullif(sum(production_mw), 0), 4
    ) as renewable_share,
    round(
        sum(production_mw * estimated_co2_g_per_kwh)
        / nullif(sum(production_mw) filter (where estimated_co2_g_per_kwh is not null), 0),
        1
    ) as estimated_co2_g_per_kwh,
    round(avg(national_co2_g_per_kwh), 1) as national_co2_g_per_kwh
from {{ ref('fct_power_mix_regional') }}
group by 1
