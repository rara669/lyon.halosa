-- Prix à la pompe plausibles, par famille de carburant :
--   carburants pétroliers (gazole, SP95, SP95-E10, SP98) : 0,80 à 3,50 €/L ;
--   E85 et GPLc, beaucoup moins taxés : 0,30 à 3,50 €/L (l'E85 est vers 0,70–0,90 €/L).
-- Hors de ces bornes : prix saisi en centimes ou en millièmes, ou colonne décalée.
select 'fct_fuel_price_observations' as model, station_id, fuel_code, price_eur_l
from {{ ref('fct_fuel_price_observations') }}
where (fuel_code in {{ petroleum_fuels() }} and price_eur_l not between 0.8 and 3.5)
   or (fuel_code not in {{ petroleum_fuels() }} and price_eur_l not between 0.3 and 3.5)
union all
select 'live_fuel_prices', station_id, fuel_code, price_eur_l
from {{ ref('live_fuel_prices') }}
where (fuel_code in {{ petroleum_fuels() }} and price_eur_l not between 0.8 and 3.5)
   or (fuel_code not in {{ petroleum_fuels() }} and price_eur_l not between 0.3 and 3.5)
