-- Amplitude de service : premier et dernier départ par ligne et type de jour.
-- Heures de service 4 h → 28 h (voir int_gtfs__trip_departures) : "Réseau de
-- nuit" = dernier départ après 0 h 30, c'est-à-dire departure_s >= 24 h 30.
with spans as (
    select
        line_code,
        day_type,
        min(departure_s) as first_departure_s,
        max(departure_s) as last_departure_s,
        count(*) as n_departures
    from {{ ref('int_gtfs__trip_departures') }}
    group by 1, 2
)

select
    s.line_code,
    l.mode_label,
    l.color_hex,
    l.is_rail,
    s.day_type,
    {{ seconds_to_hhmm('s.first_departure_s') }} as first_departure,
    {{ seconds_to_hhmm('s.last_departure_s') }} as last_departure,
    s.first_departure_s,
    s.last_departure_s,
    s.n_departures,
    s.last_departure_s >= 24 * 3600 + 30 * 60 as runs_late_night
from spans as s
left join {{ ref('dim_tcl_lines') }} as l using (line_code)
