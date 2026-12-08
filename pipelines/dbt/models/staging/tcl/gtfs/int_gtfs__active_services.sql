-- Services GTFS actifs à chaque date utile (dates candidates et leur lendemain).
-- Règles calendar / calendar_dates : voir la macro gtfs_active_services.
{{ config(materialized='table') }}

with dates as (
    select distinct candidate_date as service_date from {{ ref('int_gtfs__candidate_dates') }}
    union
    select distinct candidate_date + 1 from {{ ref('int_gtfs__candidate_dates') }}
)

{{ gtfs_active_services('dates') }}
