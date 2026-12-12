{#
  Transmission des variations du Brent aux prix à la pompe lyonnais (« pass-through »).

  1. Séries hebdomadaires (semaine ISO) : moyenne du prix médian à la pompe et du Brent
     en €/L, semaines couvertes au moins 4 jours seulement.
  2. Variations d'une semaine sur l'autre (semaines consécutives uniquement).
  3. Pour un décalage de 0 à 3 semaines : la variation à la pompe de la semaine t est
     rapprochée de celle du brut de la semaine t − décalage.
       correlation   : corrélation de Pearson des deux variations ;
       pass_through  : pente de la régression (€/L à la pompe par €/L de brut) ;
       *_up / *_down : même pente, semaines de hausse vs de baisse du brut, pour
                       tester l'asymétrie « rockets and feathers » (les prix montent
                       vite et redescendent lentement).
  Les indicateurs ne sont jugés exploitables qu'à partir de `passthrough_min_weeks`
  paires (has_enough_history), et l'asymétrie qu'avec assez de hausses ET de baisses.
#}
{% set min_weeks = var('passthrough_min_weeks', 12) %}

with weekly as (
    select
        date_trunc('week', price_date)::date as week_start,
        fuel_code,
        max(fuel_label) as fuel_label,
        avg(lyon_median_eur_l) as pump_eur_l,
        avg(brent_eur_per_litre) as crude_eur_l
    from {{ ref('mart_fuel_vs_brent_daily') }}
    where brent_eur_per_litre is not null and lyon_median_eur_l is not null
    group by 1, 2
    having count(*) >= 4
),

changes as (
    select
        *,
        pump_eur_l - lag(pump_eur_l) over w as d_pump,
        crude_eur_l - lag(crude_eur_l) over w as d_crude,
        week_start - lag(week_start) over w as gap_days
    from weekly
    window w as (partition by fuel_code order by week_start)
),

pairs as (
    select
        c.fuel_code,
        c.fuel_label,
        lags.lag_weeks,
        c.d_pump,
        p.d_crude
    from changes as c
    cross join generate_series(0, 3) as lags (lag_weeks)
    join changes as p
        on p.fuel_code = c.fuel_code
       and p.week_start = c.week_start - 7 * lags.lag_weeks
    where c.gap_days = 7 and p.gap_days = 7
)

select
    fuel_code || ':' || lag_weeks as passthrough_key,
    fuel_code,
    max(fuel_label) as fuel_label,
    lag_weeks,
    count(*) as n_weeks,
    count(*) filter (where d_crude > 0) as n_weeks_up,
    count(*) filter (where d_crude < 0) as n_weeks_down,
    round(corr(d_pump, d_crude)::numeric, 3) as correlation,
    round(regr_slope(d_pump, d_crude)::numeric, 3) as pass_through,
    round((regr_slope(d_pump, d_crude) filter (where d_crude > 0))::numeric, 3)
        as pass_through_up,
    round((regr_slope(d_pump, d_crude) filter (where d_crude < 0))::numeric, 3)
        as pass_through_down,
    count(*) >= {{ min_weeks }} as has_enough_history,
    count(*) filter (where d_crude > 0) >= {{ (min_weeks / 2) | int }}
        and count(*) filter (where d_crude < 0) >= {{ (min_weeks / 2) | int }}
        as has_enough_for_asymmetry
from pairs
group by fuel_code, lag_weeks
