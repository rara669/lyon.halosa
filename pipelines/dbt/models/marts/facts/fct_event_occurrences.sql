-- Une ligne par représentation d'un événement (un festival de 3 soirs = 3 lignes).
with occurrences as (
    select
        e.*,
        util.try_local_ts(t ->> 'begin') as begins_at,
        util.try_local_ts(t ->> 'end') as ends_at
    from {{ ref('stg_openagenda__events') }} as e
    cross join lateral jsonb_array_elements(e.timings) as t
)

select
    md5(o.event_uid || '|' || coalesce(o.begins_at::text, '')) as occurrence_id,
    o.event_uid,
    o.title,
    o.venue_name,
    o.venue_city,
    o.latitude,
    o.longitude,
    o.begins_at,
    o.ends_at,
    o.url,
    z.zone_id,
    z.zone_name,
    -- "Vie nocturne" : mots-clés explicites, ou début entre 21 h et 5 h.
    (
        lower(o.title || ' ' || o.keywords::text)
            ~ '(soir[ée]e|club|\mdj\M|techno|[ée]lectro|house|rave|party|nuit|concert|live)'
        or extract(hour from o.begins_at at time zone 'Europe/Paris') >= 21
        or extract(hour from o.begins_at at time zone 'Europe/Paris') < 5
    ) as is_nightlife
from occurrences as o
left join {{ ref('dim_zones') }} as z
    on st_contains(z.geom, st_setsrid(st_makepoint(o.longitude, o.latitude), 4326))
where o.begins_at is not null
