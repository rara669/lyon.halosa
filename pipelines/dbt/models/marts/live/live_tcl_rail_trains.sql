{#
  Rames de métro et funiculaire en circulation MAINTENANT, d'après l'horaire GTFS.

  Aucune donnée publique ne donne la position réelle des rames à Lyon (pas de
  métro dans les flux GTFS-RT / SIRI) : c'est une position THÉORIQUE, affichée
  comme telle sur le site. Le navigateur interpole chaque seconde la position le
  long du tracé à partir de `schedule` et de `service_day_epoch`.

  Deux jours de service : aujourd'hui, et hier pour les courses après minuit
  (horaires GTFS > 24:00). Fenêtre élargie de 2 min pour que les rames qui
  partent entre deux rafraîchissements (toutes les 60 s) apparaissent à l'heure.
#}
with now_paris as (
    select now() as ts, (now() at time zone 'Europe/Paris')::date as today
),

dates as (
    select today as service_date from now_paris
    union all
    select today - 1 from now_paris
),

services as (
    {{ gtfs_active_services('dates') }}
),

days as (
    select
        s.service_id,
        s.service_date,
        -- minuit local du jour de service, en secondes Unix
        extract(epoch from s.service_date::timestamp at time zone 'Europe/Paris') as day_epoch,
        extract(epoch from n.ts) as now_epoch
    from services as s
    cross join now_paris as n
)

select
    t.trip_id,
    t.line_code,
    l.mode_label,
    l.color_hex,
    t.headsign,
    t.trace_code,
    d.service_date,
    d.day_epoch::bigint as service_day_epoch,
    t.schedule
from days as d
inner join {{ ref('int_gtfs__rail_trips') }} as t on t.service_id = d.service_id
left join {{ ref('dim_tcl_lines') }} as l on l.line_code = t.line_code
where d.day_epoch + t.start_s <= d.now_epoch + 120
  and d.day_epoch + t.end_s >= d.now_epoch - 30
