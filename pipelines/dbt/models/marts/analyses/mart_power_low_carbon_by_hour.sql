-- Profil horaire du mix régional sur les 30 derniers jours (heure de Paris) : part bas
-- carbone et renouvelable, production solaire et hydraulique, consommation et CO2
-- estimé moyens à chaque heure de la journée.
select
    extract(hour from measured_at at time zone 'Europe/Paris')::int as hour_of_day,
    count(distinct (measured_at at time zone 'Europe/Paris')::date) as n_days,
    round(avg(low_carbon_share), 4) as avg_low_carbon_share,
    round(avg(renewable_share), 4) as avg_renewable_share,
    round(avg(solar_mw)) as avg_solar_mw,
    round(avg(hydro_mw)) as avg_hydro_mw,
    round(avg(consumption_mw)) as avg_consumption_mw,
    round(avg(estimated_co2_g_per_kwh), 1) as avg_estimated_co2_g_per_kwh
from {{ ref('fct_power_mix_regional') }}
where measured_at > now() - interval '30 days'
group by 1
