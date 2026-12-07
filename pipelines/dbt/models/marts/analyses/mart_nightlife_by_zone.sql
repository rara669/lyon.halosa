-- Vie nocturne et accessibilité par quartier : lieux, événements, transports.
with venues as (
    select
        zone_id,
        count(*) filter (where venue_type = 'nightclub') as n_nightclubs,
        count(*) filter (where venue_type = 'bar') as n_bars,
        count(*) filter (where venue_type = 'pub') as n_pubs,
        count(*) as n_venues
    from {{ ref('dim_nightlife_venues') }}
    group by 1
),

stops as (
    select
        zone_id,
        count(*) as n_tcl_stops,
        count(*) filter (where is_rail_stop) as n_rail_stops
    from {{ ref('dim_tcl_stops') }}
    group by 1
),

velov as (
    select z.zone_id, count(*) as n_velov_stations
    from {{ ref('live_velov_stations') }} as s
    inner join {{ ref('dim_zones') }} as z
        on st_contains(z.geom, st_setsrid(st_makepoint(s.longitude, s.latitude), 4326))
    group by 1
),

events as (
    select zone_id, count(*) as n_upcoming_nightlife_events
    from {{ ref('fct_event_occurrences') }}
    where is_nightlife and begins_at between now() and now() + interval '30 days'
    group by 1
)

select
    z.zone_id,
    z.zone_name,
    z.zone_type,
    z.area_km2,
    z.latitude,
    z.longitude,
    coalesce(v.n_nightclubs, 0) as n_nightclubs,
    coalesce(v.n_bars, 0) as n_bars,
    coalesce(v.n_pubs, 0) as n_pubs,
    coalesce(v.n_venues, 0) as n_venues,
    round(coalesce(v.n_venues, 0) / nullif(z.area_km2, 0), 1) as venues_per_km2,
    coalesce(s.n_tcl_stops, 0) as n_tcl_stops,
    coalesce(s.n_rail_stops, 0) as n_rail_stops,
    coalesce(vl.n_velov_stations, 0) as n_velov_stations,
    coalesce(e.n_upcoming_nightlife_events, 0) as n_upcoming_nightlife_events
from {{ ref('dim_zones') }} as z
left join venues as v using (zone_id)
left join stops as s using (zone_id)
left join velov as vl using (zone_id)
left join events as e using (zone_id)
where z.zone_type = 'arrondissement' or coalesce(v.n_venues, 0) > 0
