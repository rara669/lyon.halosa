{#
  Le modèle de prévision Vélo'v bat-il la méthode naïve ? Évaluation honnête,
  sans fuite de données (backtest "walk-forward").

  Cible : vélos disponibles en moyenne l'heure suivante (t+1), pour chaque station.
  - Naïf (persistance) : "comme maintenant" → prévision = vélos à t.
  - Modèle : vélos à t + variation habituelle de la station entre ces deux
    heures (même type de jour), bornée entre 0 et la capacité.
  La variation habituelle est calculée UNIQUEMENT avec les jours précédant le
  jour évalué (fenêtre "rows between unbounded preceding and 1 preceding") :
  le modèle n'a jamais vu la réponse qu'on lui demande de prédire.
#}
with hourly as (
    select
        station_number,
        hour,
        (hour at time zone 'Europe/Paris')::date as local_date,
        extract(hour from hour at time zone 'Europe/Paris')::int as hour_of_day,
        {{ day_type('hour') }} as day_type,
        capacity,
        avg_available_bikes as bikes
    from {{ ref('fct_velov_station_hourly') }}
    where n_snapshots >= 6
),

-- Moyenne de chaque (station, type de jour, heure) sur les jours PRÉCÉDENTS seulement
history as (
    select
        *,
        avg(bikes) over w as past_avg,
        count(*) over w as past_days
    from hourly
    window w as (
        partition by station_number, day_type, hour_of_day
        order by local_date
        rows between unbounded preceding and 1 preceding
    )
),

pairs as (
    select
        cur.station_number,
        cur.local_date,
        cur.hour_of_day,
        cur.bikes as bikes_now,
        nxt.bikes as actual_next,
        greatest(0, least(cur.capacity, cur.bikes + (nxt.past_avg - cur.past_avg))) as model_next
    from history as cur
    join history as nxt
        on nxt.station_number = cur.station_number
        and nxt.hour = cur.hour + interval '1 hour'
        and nxt.local_date = cur.local_date
    where cur.past_days >= 1 and nxt.past_days >= 1
),

scored as (
    select
        hour_of_day,
        abs(model_next - actual_next) as model_error,
        abs(bikes_now - actual_next) as naive_error
    from pairs
)

select
    'global' as scope,
    null::int as hour_of_day,
    count(*) as n_predictions,
    round(avg(model_error), 3) as model_mae,
    round(avg(naive_error), 3) as naive_mae,
    round(1 - avg(model_error) / nullif(avg(naive_error), 0), 4) as improvement
from scored

union all

select
    'heure',
    hour_of_day,
    count(*),
    round(avg(model_error), 3),
    round(avg(naive_error), 3),
    round(1 - avg(model_error) / nullif(avg(naive_error), 0), 4)
from scored
group by hour_of_day
