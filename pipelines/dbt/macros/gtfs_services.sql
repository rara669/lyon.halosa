{#
  Services GTFS actifs pour un ensemble de dates (CTE `dates_cte` à une colonne
  service_date), selon les règles GTFS : calendar.txt (jours de la semaine +
  période) puis exceptions de calendar_dates.txt (1 = ajouté, 2 = retiré).
  Utilisé par int_gtfs__active_services (jours de référence) et par
  live_tcl_rail_trains (aujourd'hui et hier, pour les courses après minuit).
#}
{% macro gtfs_active_services(dates_cte) %}
    select distinct a.service_date, a.service_id
    from (
        select d.service_date, c.service_id
        from {{ dates_cte }} as d
        inner join {{ source('raw', 'gtfs_calendar') }} as c
            on d.service_date between to_date(c.start_date, 'YYYYMMDD')
                and to_date(c.end_date, 'YYYYMMDD')
            and (array[c.monday, c.tuesday, c.wednesday, c.thursday, c.friday,
                       c.saturday, c.sunday])[extract(isodow from d.service_date)::int] = '1'
        union all
        select to_date(e.date, 'YYYYMMDD'), e.service_id
        from {{ source('raw', 'gtfs_calendar_dates') }} as e
        inner join {{ dates_cte }} as d on d.service_date = to_date(e.date, 'YYYYMMDD')
        where e.exception_type = '1'
    ) as a
    where not exists (
        select 1 from {{ source('raw', 'gtfs_calendar_dates') }} as r
        where r.exception_type = '2'
          and r.service_id = a.service_id
          and to_date(r.date, 'YYYYMMDD') = a.service_date
    )
{% endmacro %}
