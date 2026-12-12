-- Un taux de change est strictement positif ; un taux nul ou négatif rendrait toutes
-- les conversions USD → EUR fausses (ou ferait diviser par zéro).
select 'fct_fx_rates_daily' as model, rate_date as day, usd_per_eur
from {{ ref('fct_fx_rates_daily') }}
where usd_per_eur <= 0 or eur_per_usd <= 0
union all
select 'fct_brent_daily', price_date, usd_per_eur
from {{ ref('fct_brent_daily') }}
where usd_per_eur <= 0
