-- Dernière version connue de chaque événement OpenAgenda.
with events as (
    select
        r.ingested_at,
        r.payload ->> 'agenda_uid' as agenda_uid,
        e
    from {{ source('raw', 'events_openagenda') }} as r
    cross join lateral jsonb_array_elements(r.payload -> 'events') as e
),

latest as (
    select distinct on (e ->> 'uid') *
    from events
    order by e ->> 'uid', ingested_at desc
)

select
    (e ->> 'uid')::text as event_uid,
    agenda_uid,
    -- avec monolingual=fr l'API renvoie des chaînes ; sinon un objet {fr: …}
    coalesce(e -> 'title' ->> 'fr', e ->> 'title') as title,
    coalesce(e -> 'description' ->> 'fr', e ->> 'description') as description,
    coalesce(e -> 'keywords' -> 'fr', e -> 'keywords', '[]'::jsonb) as keywords,
    e -> 'location' ->> 'name' as venue_name,
    e -> 'location' ->> 'address' as venue_address,
    e -> 'location' ->> 'city' as venue_city,
    util.try_numeric(e -> 'location' ->> 'latitude')::float8 as latitude,
    util.try_numeric(e -> 'location' ->> 'longitude')::float8 as longitude,
    coalesce(e -> 'timings', '[]'::jsonb) as timings,
    'https://openagenda.com/agendas/' || agenda_uid || '/events/' || (e ->> 'uid') as url,
    ingested_at
from latest
