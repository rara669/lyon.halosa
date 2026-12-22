{#
  Le jour de service d'une course temps réel est celui du snapshot, la veille
  (courses de nuit) ou le lendemain (courses déjà annoncées). Toute autre date
  vient d'un start_date mal lu : le 21/12/2026, bus-tracker a commencé à envoyer
  des chaînes vides, lues comme l'an 1 av. J.-C., ce qui fusionnait les courses
  de jours différents dans fct_tcl_rt_trip_delays.
#}
select snapshot_at, trip_id, start_date
from {{ ref('stg_tcl_rt__trip_updates') }}
where snapshot_at > now() - interval '3 hours'
  and start_date is not null
  and start_date not between (snapshot_at at time zone 'Europe/Paris')::date - 1
                         and (snapshot_at at time zone 'Europe/Paris')::date + 1
