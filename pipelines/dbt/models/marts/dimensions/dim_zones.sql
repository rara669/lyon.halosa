{{ config(post_hook="create index if not exists {{ this.name }}_geom_idx on {{ this }} using gist (geom)") }}

select
    zone_id,
    zone_name,
    zone_type,
    round((st_area(geom::geography) / 1e6)::numeric, 2) as area_km2,
    st_y(st_pointonsurface(geom)) as latitude,
    st_x(st_pointonsurface(geom)) as longitude,
    geom
from {{ ref('stg_geo__zones') }}
