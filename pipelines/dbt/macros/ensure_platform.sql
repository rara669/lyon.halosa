{#
  Exécuté en on-run-start. Idempotent.
  - PostGIS pour les jointures spatiales (bar → quartier, arrêt → quartier…)
  - util.try_* : conversions "tolérantes" — une valeur mal formée côté API
    devient NULL au lieu de faire échouer toute la vue.
  - tables raw.* : même structure que PostgresResource.ensure_raw_table (Python).
#}
{% macro raw_tables() %}
  {{ return([
    'weather_forecast', 'weather_archive', 'velov_stations',
    'tcl_stops', 'tcl_lines', 'tcl_alerts', 'tcl_passages',
    'tcl_park_rides', 'tcl_park_rides_live',
    'tcl_rt_trip_updates', 'tcl_rt_vehicles', 'tcl_rt_alerts',
    'geo_zones', 'osm_nightlife', 'events_openagenda', 'air_quality',
    'eco2mix_regional', 'eco2mix_national', 'fuel_prices_lyon', 'brent_prices', 'ecb_fx_rates'
  ]) }}
{% endmacro %}

{% macro ensure_platform() %}
create extension if not exists postgis;
create schema if not exists raw;
create schema if not exists ops;
create schema if not exists util;

create or replace function util.try_local_ts(value text) returns timestamptz
language plpgsql stable as $$
begin
    if value is null or btrim(value) = '' then
        return null;
    end if;
    -- horodatage avec fuseau explicite : tel quel ; sinon, heure locale de Lyon
    if value ~ '\d{2}:\d{2}(:\d{2}(\.\d+)?)?([+-]\d{2}(:?\d{2})?|Z)$' then
        return value::timestamptz;
    end if;
    return value::timestamp at time zone 'Europe/Paris';
exception when others then
    return null;
end $$;

create or replace function util.try_numeric(value text) returns numeric
language plpgsql immutable as $$
begin
    return nullif(btrim(value), '')::numeric;
exception when others then
    return null;
end $$;

{% for t in raw_tables() %}
create table if not exists raw.{{ t }} (
    id          bigint generated always as identity primary key,
    ingested_at timestamptz not null default now(),
    source_url  text        not null,
    payload     jsonb       not null
);
create index if not exists {{ t }}_ingested_at_idx on raw.{{ t }} (ingested_at);
{% endfor %}

{# Tables GTFS (même définition que lyon_pipelines/gtfs.py) : vides tant que le
   flux n'est pas chargé, pour que les modèles horaires se construisent quand même. #}
{% set gtfs = {
    'routes': ['route_id', 'agency_id', 'route_short_name', 'route_long_name', 'route_type',
               'route_color', 'route_text_color'],
    'trips': ['route_id', 'service_id', 'trip_id', 'trip_headsign', 'direction_id', 'shape_id'],
    'stops': ['stop_id', 'stop_code', 'stop_name', 'stop_lat', 'stop_lon', 'location_type',
              'parent_station', 'wheelchair_boarding'],
    'calendar': ['service_id', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday',
                 'saturday', 'sunday', 'start_date', 'end_date'],
    'calendar_dates': ['service_id', 'date', 'exception_type'],
    'stop_times': ['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence'],
} %}
{% for name, columns in gtfs.items() %}
create table if not exists raw.gtfs_{{ name }} (
    {% for c in columns %}{{ c }} text{{ ',' if not loop.last }}{% endfor %}
);
{% endfor %}
create table if not exists raw.gtfs_feed_info (
    loaded_at timestamptz default now(),
    sha256 text,
    size_bytes bigint,
    row_counts jsonb
);
alter table raw.gtfs_feed_info add column if not exists source text;
{% endmacro %}
