-- La conversion du Brent en €/L se refait à l'envers : €/L × (USD pour 1 €) × 158,987 L
-- doit redonner le prix en USD/baril (à l'arrondi près). Attrape un taux inversé
-- (EUR pour 1 USD au lieu de USD pour 1 EUR) ou une erreur d'unité.
select price_date, usd_per_bbl, usd_per_eur, eur_per_litre
from {{ ref('fct_brent_daily') }}
where eur_per_litre is not null
  and abs(eur_per_litre * usd_per_eur * {{ litres_per_barrel() }} - usd_per_bbl) > 0.05
