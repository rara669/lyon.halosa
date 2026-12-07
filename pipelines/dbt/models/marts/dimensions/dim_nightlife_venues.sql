select
    v.osm_id,
    v.venue_type,
    case v.venue_type
        when 'nightclub' then 'Boîte de nuit'
        when 'bar' then 'Bar'
        when 'pub' then 'Pub'
    end as venue_type_label,
    v.venue_name,
    v.opening_hours,
    v.website,
    v.latitude,
    v.longitude,
    z.zone_id,
    z.zone_name
from {{ ref('stg_osm__nightlife_venues') }} as v
left join {{ ref('dim_zones') }} as z
    on st_contains(z.geom, st_setsrid(st_makepoint(v.longitude, v.latitude), 4326))
where v.latitude is not null
