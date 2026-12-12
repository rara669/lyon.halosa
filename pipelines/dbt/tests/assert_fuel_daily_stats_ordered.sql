-- Statistiques quotidiennes cohérentes : min ≤ médiane ≤ max, et au moins une station.
select daily_key, n_stations, min_eur_l, median_eur_l, max_eur_l
from {{ ref('fct_fuel_prices_daily') }}
where n_stations < 1
   or min_eur_l > median_eur_l
   or median_eur_l > max_eur_l
