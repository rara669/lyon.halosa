-- Services GTFS actifs à chaque date utile (dates candidates et leur lendemain),
-- selon les règles GTFS : calendar.txt (jours de la semaine + période) puis
-- exceptions de calendar_dates.txt (1 = service ajouté, 2 = service retiré).
{{ config(materialized='table') }}

with dates as (
    select distinct candidate_date as service_date from {{ ref('int_gtfs__candidate_dates') }}
    union
    select distinct candidate_date + 1 from {{ ref('int_gtfs__candidate_dates') }}
),

calendar as (
    select
        service_id,
        to_date(start_date, 'YYYYMMDD') as start_date,
        to_date(end_date, 'YYYYMMDD') as end_date,
        array[monday, tuesday, wednesday, thursday, friday, saturday, sunday] as weekdays
    from {{ source('raw', 'gtfs_calendar') }}
),

exceptions as (
    select service_id, to_date(date, 'YYYYMMDD') as service_date, exception_type
    from {{ source('raw', 'gtfs_calendar_dates') }}
),

from_calendar as (
    select d.service_date, c.service_id
    from dates as d
    inner join calendar as c
        on d.service_date between c.start_date and c.end_date
        and c.weekdays[extract(isodow from d.service_date)::int] = '1'
),

added as (
    select e.service_date, e.service_id
    from exceptions as e
    inner join dates as d using (service_date)
    where e.exception_type = '1'
)

select distinct a.service_date, a.service_id
from (
    select * from from_calendar
    union all
    select * from added
) as a
where not exists (
    select 1 from exceptions as r
    where r.exception_type = '2'
      and r.service_id = a.service_id
      and r.service_date = a.service_date
)
