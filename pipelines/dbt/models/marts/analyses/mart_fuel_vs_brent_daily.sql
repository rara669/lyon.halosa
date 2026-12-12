{#
  Prix médian à la pompe à Lyon face au pétrole brut, jour par jour et par carburant
  pétrolier (gazole, SP95-E10, SP95, SP98) :
    - brent_eur_per_litre : dernier Brent connu à cette date (au plus 10 jours avant :
      l'EIA publie avec quelques jours de retard), converti en €/L ;
    - spread_eur_l : écart pompe − brut = taxes (TICPE, TVA), raffinage, logistique,
      distribution et marges ;
    - crude_share : part du brut dans le prix payé.
#}
select
    d.price_date,
    d.fuel_code,
    d.fuel_label,
    d.n_stations,
    d.median_eur_l as lyon_median_eur_l,
    d.is_provisional,
    b.price_date as brent_date,
    b.usd_per_bbl as brent_usd_per_bbl,
    b.eur_per_litre as brent_eur_per_litre,
    round(d.median_eur_l - b.eur_per_litre, 3) as spread_eur_l,
    round(b.eur_per_litre / nullif(d.median_eur_l, 0), 4) as crude_share
from {{ ref('fct_fuel_prices_daily') }} as d
left join lateral (
    select f.price_date, f.usd_per_bbl, f.eur_per_litre
    from {{ ref('fct_brent_daily') }} as f
    where f.price_date <= d.price_date
      and f.price_date > d.price_date - 10
      and f.eur_per_litre is not null
    order by f.price_date desc
    limit 1
) as b on true
where d.fuel_code in {{ petroleum_fuels() }}
