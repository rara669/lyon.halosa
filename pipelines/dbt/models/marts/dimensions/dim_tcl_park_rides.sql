select
    p.*,
    z.zone_name
from {{ ref('stg_tcl__park_rides') }} as p
left join {{ ref('dim_zones') }} as z
    on st_contains(z.geom, st_setsrid(st_makepoint(p.longitude, p.latitude), 4326))
