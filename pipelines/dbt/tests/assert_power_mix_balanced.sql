-- Bilan électrique régional : à chaque quart d'heure,
--   production + échanges + pompage + batteries = consommation
-- (RTE publie des valeurs qui bouclent au MW près). Tolérance : 150 MW ou 3 % de la
-- consommation, pour les arrondis et les filières non ventilées. Au-delà : colonne
-- renommée, signe inversé ou filière oubliée au parsing.
select measured_at, consumption_mw, production_mw, exchanges_mw, pumping_mw, balance_gap_mw
from {{ ref('fct_power_mix_regional') }}
where consumption_mw is not null
  and nuclear_mw is not null
  and hydro_mw is not null
  and exchanges_mw is not null
  and abs(balance_gap_mw) > greatest(150, 0.03 * consumption_mw)
