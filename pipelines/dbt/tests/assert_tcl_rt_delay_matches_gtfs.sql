{#
  Contrat entre deux sources : le retard GTFS-RT de bus-tracker doit être un
  retard ABSOLU, c.-à-d. heure estimée − horaire théorique GTFS de la même course
  au même arrêt. Vérifié à la mise en place (99 % d'accord à ±1 min) ; ce test
  le revérifie à chaque run sur les 3 dernières heures. S'il échoue, bus-tracker
  a changé de méthode (ou d'identifiants de courses) et les retards affichés
  ne veulent plus dire la même chose.
  Horaire GTFS = midi − 12 h du jour de service + secondes GTFS (gère l'heure d'été).
  Le jour de service est déduit de l'horaire GTFS quand le flux ne le donne pas
  (voir stg_tcl_rt__trip_updates) : le test vérifie alors le retard à l'arrêt,
  pas le jour lui-même (couvert par assert_tcl_rt_start_date_plausible).
#}
with updates as (
    select trip_id, start_date, stop_id, delay_s, expected_at
    from {{ ref('stg_tcl_rt__trip_updates') }}
    where snapshot_at > now() - interval '3 hours'
      and expected_at is not null
      and delay_s is not null
      and start_date is not null
),

compared as (
    select
        abs(
            extract(epoch from u.expected_at - (
                ((u.start_date + time '12:00') at time zone 'Europe/Paris')
                - interval '12 hours'
                + make_interval(secs => st.departure_s)
            )) - u.delay_s
        ) <= 60 as agrees
    from updates as u
    join {{ ref('stg_gtfs__stop_times') }} as st
        on st.trip_id = u.trip_id and st.stop_id = u.stop_id
)

select count(*) as n_compared, round(avg(agrees::int), 3) as agreement
from compared
having count(*) >= 200          -- assez de points pour conclure (sinon : pas d'avis)
   and avg(agrees::int) < 0.95  -- moins de 95 % d'accord → échec
