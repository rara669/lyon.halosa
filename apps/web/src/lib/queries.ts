// Toutes les lectures du site, typées. Les tables viennent des marts dbt
// (pipelines/dbt/models/marts) et du schéma ops (Dagster).
import { db } from "./db";

// ── Live ──────────────────────────────────────────────────────────────────
export type WeatherCurrent = {
  observed_at: Date;
  temperature_c: number;
  apparent_temperature_c: number;
  relative_humidity_pct: number;
  precipitation_mm: number;
  weather_label: string | null;
  weather_emoji: string | null;
  wind_speed_kmh: number;
  refreshed_at: Date;
};
export type WeatherHour = {
  forecast_at: Date;
  temperature_c: number;
  precipitation_mm: number;
  precipitation_probability_pct: number | null;
  weather_emoji: string | null;
};
export type WeatherDay = {
  forecast_date: Date;
  weather_label: string | null;
  weather_emoji: string | null;
  temperature_min_c: number;
  temperature_max_c: number;
  precipitation_sum_mm: number;
  precipitation_probability_max_pct: number | null;
};
export type VelovSummary = {
  n_stations: number;
  n_open_stations: number;
  n_empty_stations: number;
  n_full_stations: number;
  available_bikes: number;
  available_ebikes: number;
  available_stands: number;
  total_capacity: number;
  refreshed_at: Date | null;
};
export type VelovStation = {
  station_number: number;
  station_name: string;
  availability_state: "disponible" | "vide" | "pleine" | "fermée";
  capacity: number;
  available_bikes: number;
  available_ebikes: number;
  available_stands: number;
  latitude: number;
  longitude: number;
};
export type TclAlert = {
  source: "grandlyon" | "bus_tracker";
  alert_key: string;
  alert_type: string | null;
  is_short_term: boolean;
  mode_label: string | null;
  severity_level: number | null;
  transport_mode: string | null;
  line_code: string | null;
  operating_line_code: string | null;
  color_hex: string | null;
  title: string | null;
  message: string | null;
  starts_at: Date | null;
  ends_at: Date | null;
};
export type TclPassage = {
  stop_name: string | null;
  line_code: string;
  color_hex: string | null;
  direction: string | null;
  passes_at: Date;
  wait_label: string | null;
  is_realtime: boolean;
};
export type TclNetworkStatus = {
  n_trips: number;
  n_vehicles: number;
  avg_delay_min: number | null;
  on_time_share: number | null;
  n_trips_over_5min: number;
  refreshed_at: Date | null;
};
export type LiveData = {
  weather: { current: WeatherCurrent | null; hours: WeatherHour[]; days: WeatherDay[] };
  velov: { summary: VelovSummary | null; stations: VelovStation[] };
  tcl: {
    configured: boolean;
    refreshedAt: Date | null;
    status: TclNetworkStatus | null;
    alerts: TclAlert[];
    passages: TclPassage[];
  };
  generatedAt: string;
};

export async function getLiveData(): Promise<LiveData | null> {
  return db(async (sql) => {
    const [current, hours, days, summary, stations, tclStatus, alerts, passages] =
      await Promise.all([
        sql<WeatherCurrent[]>`select * from marts.live_weather_current`,
        sql<WeatherHour[]>`select * from marts.live_weather_hourly order by forecast_at`,
        sql<WeatherDay[]>`select * from marts.live_weather_daily order by forecast_date`,
        sql<VelovSummary[]>`select * from marts.live_velov_summary`,
        sql<VelovStation[]>`
          select station_number, station_name, availability_state, capacity, available_bikes,
                 available_ebikes, available_stands, latitude, longitude
          from marts.live_velov_stations`,
        sql<TclNetworkStatus[]>`select * from marts.live_tcl_network_status`,
        sql<TclAlert[]>`select * from marts.live_tcl_alerts order by severity_level nulls last, line_code`,
        sql<TclPassage[]>`
          select stop_name, line_code, color_hex, direction, passes_at, wait_label, is_realtime
          from marts.live_tcl_passages order by stop_name, line_code, passes_at`,
      ]);
    const status = tclStatus[0]?.refreshed_at ? tclStatus[0] : null;
    return {
      weather: { current: current[0] ?? null, hours: [...hours], days: [...days] },
      velov: { summary: summary[0] ?? null, stations: [...stations] },
      tcl: {
        configured: status !== null || alerts.length > 0,
        refreshedAt: status?.refreshed_at ?? alerts[0]?.starts_at ?? null,
        status,
        alerts: [...alerts],
        passages: [...passages],
      },
      generatedAt: new Date().toISOString(),
    };
  });
}

export type RailLine = {
  line_code: string;
  mode_label: string;
  color_hex: string;
  geojson: GeoJSON.Geometry;
};

export async function getRailLines() {
  return db((sql) => sql<RailLine[]>`select * from marts.map_tcl_rail_lines order by line_code`);
}

// ── Historique ────────────────────────────────────────────────────────────
export type WeatherDaily = {
  day: Date;
  temperature_min_c: number;
  temperature_max_c: number;
  temperature_avg_c: number;
  precipitation_sum_mm: number;
  rainy_hours: number;
};

export async function getWeatherDaily(days: number) {
  return db(
    (sql) => sql<WeatherDaily[]>`
      select day, temperature_min_c, temperature_max_c, temperature_avg_c,
             precipitation_sum_mm, rainy_hours
      from marts.mart_weather_daily
      where day >= current_date - ${days}::int
      order by day`,
  );
}

export type VelovNetworkHour = {
  hour: Date;
  avg_docked_bikes: number;
  docked_share: number;
  avg_empty_stations: number;
};

export async function getVelovNetworkHourly(days: number) {
  return db(
    (sql) => sql<VelovNetworkHour[]>`
      select hour, avg_docked_bikes, docked_share, avg_empty_stations
      from marts.fct_velov_network_hourly
      where hour >= now() - make_interval(days => ${days}::int)
      order by hour`,
  );
}

export type VelovStationRank = {
  station_number: number;
  station_name: string;
  empty_share: number;
  n_hours: number;
};

export async function getVelovEmptiestStations(days: number) {
  return db(
    (sql) => sql<VelovStationRank[]>`
      select station_number, max(station_name) as station_name,
             round(sum(n_empty_snapshots)::numeric / nullif(sum(n_snapshots), 0), 3) as empty_share,
             count(*) as n_hours
      from marts.fct_velov_station_hourly
      where hour >= now() - make_interval(days => ${days}::int)
      group by station_number
      having sum(n_snapshots) >= 12
      order by empty_share desc, station_number
      limit 10`,
  );
}

export type TclDisruptionHour = {
  hour: Date;
  avg_active_alerts: number;
  avg_lines_affected: number;
  avg_rail_alerts: number;
};

export async function getTclDisruptionsHourly(days: number) {
  return db(
    (sql) => sql<TclDisruptionHour[]>`
      select hour, avg_active_alerts, avg_lines_affected, avg_rail_alerts
      from marts.fct_tcl_disruptions_hourly
      where hour >= now() - make_interval(days => ${days}::int)
      order by hour`,
  );
}

export type EventsDay = {
  day: Date;
  n_events: number;
  n_nightlife_events: number;
};

export async function getEventsDaily(daysBack: number, daysAhead: number) {
  return db(
    (sql) => sql<EventsDay[]>`
      select day, n_events, n_nightlife_events
      from marts.mart_events_daily
      where day between current_date - ${daysBack}::int and current_date + ${daysAhead}::int
      order by day`,
  );
}

export type EventOccurrence = {
  occurrence_id: string;
  title: string;
  venue_name: string | null;
  zone_name: string | null;
  begins_at: Date;
  url: string;
};

export async function getUpcomingNightlifeEvents(limit: number) {
  return db(
    (sql) => sql<EventOccurrence[]>`
      select occurrence_id, title, venue_name, zone_name, begins_at, url
      from marts.fct_event_occurrences
      where is_nightlife and begins_at >= now()
      order by begins_at
      limit ${limit}`,
  );
}

// ── Analyses ──────────────────────────────────────────────────────────────
export type VelovWeatherEffect = {
  precipitation_bucket: "sec" | "bruine" | "pluie";
  n_hours: number;
  avg_docked_share: number;
  docked_share_delta_pts: number;
};

export async function getVelovWeatherEffect() {
  return db((sql) => sql<VelovWeatherEffect[]>`select * from marts.mart_velov_vs_weather`);
}

export type VelovProfilePoint = {
  hour_of_day: number;
  precipitation_bucket: "sec" | "pluie";
  avg_docked_share: number;
  n_hours: number;
};

export async function getVelovHourlyProfile() {
  return db(
    (sql) => sql<VelovProfilePoint[]>`
      select hour_of_day, precipitation_bucket, avg_docked_share, n_hours
      from marts.mart_velov_hourly_profile order by hour_of_day`,
  );
}

export type DisruptionWeather = {
  dimension: "précipitations" | "température";
  bucket: string;
  n_hours: number;
  avg_active_alerts: number;
  avg_lines_affected: number;
};

export async function getDisruptionsVsWeather() {
  return db(
    (sql) => sql<DisruptionWeather[]>`
      select dimension, bucket, n_hours, avg_active_alerts, avg_lines_affected
      from marts.mart_disruptions_vs_weather`,
  );
}

export type NightlifeZone = {
  zone_id: string;
  zone_name: string;
  zone_type: string;
  area_km2: number;
  n_nightclubs: number;
  n_bars: number;
  n_pubs: number;
  n_venues: number;
  venues_per_km2: number;
  n_tcl_stops: number;
  n_rail_stops: number;
  n_velov_stations: number;
  n_upcoming_nightlife_events: number;
};

export async function getNightlifeByZone() {
  return db(
    (sql) => sql<NightlifeZone[]>`
      select * from marts.mart_nightlife_by_zone order by n_venues desc, zone_name`,
  );
}

export type NightlifeVenue = {
  osm_id: string;
  venue_type: "nightclub" | "bar" | "pub";
  venue_type_label: string;
  venue_name: string | null;
  zone_name: string | null;
  latitude: number;
  longitude: number;
};

export async function getNightlifeVenues() {
  return db(
    (sql) => sql<NightlifeVenue[]>`
      select osm_id, venue_type, venue_type_label, venue_name, zone_name, latitude, longitude
      from marts.dim_nightlife_venues
      where zone_name is not null`,
  );
}

// ── Plateforme ────────────────────────────────────────────────────────────
export type CatalogEntry = {
  schema_name: string;
  table_name: string;
  layer: "bronze" | "silver" | "gold" | "ops";
  category: string;
  object_type: "table" | "vue";
  description: string | null;
  columns: { name: string; type: string; description: string | null }[];
  row_count: number | null;
  size_bytes: number | null;
  last_loaded_at: Date | null;
  refreshed_at: Date;
};

export async function getCatalog() {
  return db(
    (sql) => sql<CatalogEntry[]>`
      select * from ops.dataset_catalog
      order by array_position(array['bronze','silver','gold','ops'], layer), category, table_name`,
  );
}

export type SourceFreshness = {
  table_name: string;
  category: string;
  last_loaded_at: Date | null;
  age_minutes: number | null;
  row_count: number | null;
  size_bytes: number | null;
};

export async function getSourceFreshness() {
  return db(
    (sql) => sql<SourceFreshness[]>`
      select table_name, category, last_loaded_at, row_count, size_bytes,
             round(extract(epoch from now() - last_loaded_at)::numeric / 60, 1) as age_minutes
      from ops.dataset_catalog where schema_name = 'raw'
      order by last_loaded_at desc nulls last`,
  );
}

export type JobHealth = {
  job_name: string;
  n_runs: number;
  n_success: number;
  n_failure: number;
  last_status: string;
  last_started_at: Date | null;
  avg_duration_s: number | null;
};

export async function getJobHealth() {
  return db(
    (sql) => sql<JobHealth[]>`
      select job_name,
             count(*) as n_runs,
             count(*) filter (where status = 'SUCCESS') as n_success,
             count(*) filter (where status = 'FAILURE') as n_failure,
             (array_agg(status order by started_at desc nulls last))[1] as last_status,
             max(started_at) as last_started_at,
             round(avg(duration_s), 1) as avg_duration_s
      from ops.pipeline_runs
      where job_name <> '__ASSET_JOB' and started_at >= now() - interval '24 hours'
      group by job_name
      order by job_name`,
  );
}

export type RecentFailure = {
  run_id: string;
  job_name: string;
  started_at: Date | null;
};

export async function getRecentFailures() {
  return db(
    (sql) => sql<RecentFailure[]>`
      select run_id, job_name, started_at from ops.pipeline_runs
      where status = 'FAILURE' order by started_at desc nulls last limit 5`,
  );
}

export type DbtResult = {
  resource_type: "model" | "test" | "seed";
  name: string;
  model_name: string;
  status: string;
  failures: number | null;
  execution_time_s: number;
  message: string | null;
  run_at: Date;
};

export async function getLastDbtRun() {
  return db(
    (sql) => sql<DbtResult[]>`
      select resource_type, name, model_name, status, failures, execution_time_s, message, run_at
      from ops.dbt_results
      where invocation_id = (
        select invocation_id from ops.dbt_results order by run_at desc limit 1
      )
      order by case when status in ('pass', 'success') then 1 else 0 end,
               resource_type, model_name, name`,
  );
}

/** Fraîcheur temps réel des sources live (le catalogue n'est rafraîchi qu'à l'heure). */
export async function getLiveFreshness() {
  return db(
    (sql) => sql<{ table_name: string; last_loaded_at: Date | null; age_minutes: number | null }[]>`
      select table_name, last_loaded_at,
             round(extract(epoch from now() - last_loaded_at)::numeric / 60, 1) as age_minutes
      from (
        select 'velov_stations' as table_name, max(refreshed_at) as last_loaded_at
        from marts.live_velov_summary
        union all
        select 'weather_forecast', max(refreshed_at) from marts.live_weather_current
      ) as live`,
  );
}

// ── Réseau TCL ────────────────────────────────────────────────────────────
// Ordre d'affichage : métro, funiculaire, tram, puis bus (C1, C2… avant 2, 3…).
const LINE_ORDER = `
  array_position(array['Métro','Funiculaire','Tramway','Bus'], mode_label),
  (line_code ~ '^C') desc,
  coalesce(nullif(regexp_replace(line_code, '\\D', '', 'g'), '')::int, 9999),
  line_code`;

export type TclLine = {
  line_code: string;
  mode_label: "Métro" | "Funiculaire" | "Tramway" | "Bus";
  color_hex: string | null;
  terminus_a: string | null;
  terminus_b: string | null;
};

export async function getTclLines() {
  return db(
    (sql) => sql<TclLine[]>`
      select line_code, mode_label, color_hex, terminus_a, terminus_b
      from marts.dim_tcl_lines order by ${sql.unsafe(LINE_ORDER)}`,
  );
}

export type TclNetworkSummary = {
  modes: { mode_label: string; n_lines: number }[];
  n_stops: number;
  n_accessible_stops: number;
  n_rail_stops: number;
  n_park_rides: number;
  park_ride_capacity: number;
};

export async function getTclNetworkSummary() {
  return db(async (sql): Promise<TclNetworkSummary> => {
    const [modes, stops, parks] = await Promise.all([
      sql<{ mode_label: string; n_lines: number }[]>`
        select mode_label, count(*) as n_lines from marts.dim_tcl_lines
        group by mode_label
        order by array_position(array['Métro','Funiculaire','Tramway','Bus'], mode_label)`,
      sql<{ n_stops: number; n_accessible_stops: number; n_rail_stops: number }[]>`
        select count(*) as n_stops,
               count(*) filter (where is_accessible) as n_accessible_stops,
               count(*) filter (where is_rail_stop) as n_rail_stops
        from marts.dim_tcl_stops`,
      sql<{ n_park_rides: number; park_ride_capacity: number }[]>`
        select count(*) as n_park_rides, coalesce(sum(capacity), 0) as park_ride_capacity
        from marts.dim_tcl_park_rides`,
    ]);
    return { modes: [...modes], ...stops[0], ...parks[0] };
  });
}

export type NetworkLine = TclLine & { is_rail: boolean; geojson: GeoJSON.Geometry };
export type NetworkStop = {
  stop_id: string;
  stop_name: string;
  line_codes: string[];
  is_rail_stop: boolean;
  is_accessible: boolean;
  latitude: number;
  longitude: number;
};
export type ParkRide = {
  park_ride_id: string;
  park_ride_name: string;
  capacity: number | null;
  accessible_spaces: number | null;
  opening_hours: string | null;
  latitude: number;
  longitude: number;
};
export type TclNetwork = { lines: NetworkLine[]; stops: NetworkStop[]; parkRides: ParkRide[] };

export async function getTclNetwork() {
  return db(async (sql): Promise<TclNetwork> => {
    const [lines, stops, parkRides] = await Promise.all([
      sql<NetworkLine[]>`
        select line_code, mode_label, color_hex, terminus_a, terminus_b, is_rail, geojson
        from marts.map_tcl_lines`,
      sql<NetworkStop[]>`
        select stop_id, stop_name, line_codes, is_rail_stop, is_accessible, latitude, longitude
        from marts.dim_tcl_stops where latitude is not null`,
      sql<ParkRide[]>`
        select park_ride_id, park_ride_name, capacity, accessible_spaces, opening_hours,
               latitude, longitude
        from marts.dim_tcl_park_rides where latitude is not null`,
    ]);
    return { lines: [...lines], stops: [...stops], parkRides: [...parkRides] };
  });
}

export type ServiceSpan = {
  line_code: string;
  mode_label: string | null;
  color_hex: string | null;
  day_type: "semaine" | "vendredi" | "samedi" | "dimanche";
  first_departure: string;
  last_departure: string;
  last_departure_s: number;
  n_departures: number;
  runs_late_night: boolean;
};

export type LineFrequency = {
  day_type: ServiceSpan["day_type"];
  service_hour: number;
  departures_per_hour: number;
  avg_headway_min: number;
};

export async function getLineSchedule(lineCode: string) {
  return db(async (sql) => {
    const [spans, frequency] = await Promise.all([
      sql<ServiceSpan[]>`
        select * from marts.mart_tcl_line_service_span where line_code = ${lineCode}
        order by array_position(array['semaine','vendredi','samedi','dimanche'], day_type)`,
      sql<LineFrequency[]>`
        select day_type, service_hour, departures_per_hour, avg_headway_min
        from marts.mart_tcl_line_frequency where line_code = ${lineCode}
        order by service_hour`,
    ]);
    return { spans: [...spans], frequency: [...frequency] };
  });
}

export async function getGtfsStatus() {
  return db(async (sql) => {
    const [row] = await sql<{ n_lines: number }[]>`
      select count(distinct line_code) as n_lines from marts.mart_tcl_line_service_span`;
    return row?.n_lines ?? 0;
  });
}

export async function getNightLines() {
  return db(
    (sql) => sql<ServiceSpan[]>`
      select * from marts.mart_tcl_line_service_span
      where runs_late_night and day_type in ('vendredi', 'samedi')
      order by last_departure_s desc, line_code`,
  );
}

export type LineAlerts = {
  line_code: string;
  mode_label: string | null;
  color_hex: string | null;
  disrupted_share: number;
  n_distinct_alerts: number;
};

export async function getAlertsByLine(limit: number) {
  return db(
    (sql) => sql<LineAlerts[]>`
      select * from marts.mart_tcl_alerts_by_line
      order by disrupted_share desc, line_code limit ${limit}`,
  );
}

export type LinePunctuality = {
  source: "grandlyon" | "bus_tracker";
  line_code: string;
  mode_label: string | null;
  color_hex: string | null;
  n_courses: number;
  avg_delay_min: number | null;
  on_time_share: number | null;
  avg_drift_min: number | null;
  headway_cv: number | null;
  avg_observed_headway_min: number | null;
};

export async function getPunctuality() {
  return db(
    (sql) => sql<LinePunctuality[]>`
      select * from marts.mart_tcl_punctuality_by_line
      -- source officielle en priorité ; sinon le flux GTFS-RT (tout le réseau)
      where source = (
        select source from marts.mart_tcl_punctuality_by_line
        order by (source = 'grandlyon') desc limit 1
      )
      order by on_time_share asc nulls last, line_code`,
  );
}

export async function getCurrentAlerts() {
  return db(
    (sql) => sql<TclAlert[]>`select * from marts.live_tcl_alerts order by severity_level nulls last, line_code`,
  );
}

export type GtfsFeed = { source: string | null; loaded_at: Date };

/** Origine du GTFS chargé (officiel Grand Lyon ou export public ODbL). */
export async function getGtfsFeed() {
  return db(async (sql) => {
    const [row] = await sql<GtfsFeed[]>`
      select source, loaded_at from ops.gtfs_feed order by loaded_at desc limit 1`;
    return row ?? null;
  });
}

export async function getTclNetworkStatus() {
  return db(async (sql) => {
    const [row] = await sql<TclNetworkStatus[]>`select * from marts.live_tcl_network_status`;
    return row?.refreshed_at ? row : null;
  });
}

export type TclVehicle = {
  vehicle_id: string;
  line_code: string | null;
  mode_label: string | null;
  color_hex: string | null;
  latitude: number;
  longitude: number;
  delay_s: number | null;
};

export async function getTclVehicles() {
  return db(
    (sql) => sql<TclVehicle[]>`
      select vehicle_id, line_code, mode_label, color_hex, latitude, longitude, delay_s
      from marts.live_tcl_vehicles`,
  );
}
