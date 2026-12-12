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
  air: AirQuality | null;
  velov: { summary: VelovSummary | null; stations: VelovStation[] };
  /** Rames métro / funiculaire en circulation, position estimée d'après l'horaire. */
  railTrains: RailTrain[];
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
    const [current, hours, days, summary, stations, tclStatus, alerts, passages, air, trains] =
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
        sql<AirQuality[]>`select * from marts.live_air_quality`,
        sql<RailTrain[]>`
          select trip_id, line_code, mode_label, color_hex, headsign, trace_code,
                 service_day_epoch::float8 as service_day_epoch, schedule
          from marts.live_tcl_rail_trains`,
      ]);
    const status = tclStatus[0]?.refreshed_at ? tclStatus[0] : null;
    return {
      weather: { current: current[0] ?? null, hours: [...hours], days: [...days] },
      air: air[0] ?? null,
      velov: { summary: summary[0] ?? null, stations: [...stations] },
      railTrains: [...trains],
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

/** Course de métro / funiculaire en circulation (horaire GTFS projeté sur le tracé). */
export type RailTrain = {
  trip_id: string;
  line_code: string;
  mode_label: string | null;
  color_hex: string | null;
  headsign: string | null;
  trace_code: string;
  /** Minuit local du jour de service, en secondes Unix. */
  service_day_epoch: number;
  /** [secondes depuis minuit du jour de service, fraction du tracé 0→1, arrêt] */
  schedule: [number, number, string][];
};

/** Tracé exact d'une ligne dans un sens : le "rail" des rames estimées. */
export type RailTrace = {
  trace_code: string;
  line_code: string;
  coordinates: [number, number][]; // [lon, lat]
};

export async function getRailTraces() {
  return db((sql) => sql<RailTrace[]>`select * from marts.map_tcl_rail_traces`);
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
  /** heures servies par la source officielle / par le secours GTFS-RT bus-tracker */
  n_hours_grandlyon: number;
  n_hours_bus_tracker: number;
  avg_active_alerts: number;
  avg_lines_affected: number;
};

export async function getDisruptionsVsWeather() {
  return db(
    (sql) => sql<DisruptionWeather[]>`
      select dimension, bucket, n_hours, n_hours_grandlyon, n_hours_bus_tracker,
             avg_active_alerts, avg_lines_affected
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
  /** runs terminés (succès, échec ou annulation) : les runs en cours ne comptent pas */
  n_runs: number;
  n_success: number;
  n_failure: number;
  /** runs encore en cours (non comptés dans n_runs) */
  n_running: number;
  /** statut du tout dernier run, en cours compris */
  last_status: string;
  /** statut du dernier run TERMINÉ : c'est lui qui dit si le job est en échec */
  last_finished_status: string | null;
  last_started_at: Date | null;
  avg_duration_s: number | null;
};

const FINISHED_RUN = `status in ('SUCCESS', 'FAILURE', 'CANCELED')`;

export async function getJobHealth() {
  return db(
    (sql) => sql<JobHealth[]>`
      select job_name,
             count(*) filter (where ${sql.unsafe(FINISHED_RUN)}) as n_runs,
             count(*) filter (where status = 'SUCCESS') as n_success,
             count(*) filter (where status = 'FAILURE') as n_failure,
             count(*) filter (where not ${sql.unsafe(FINISHED_RUN)}) as n_running,
             (array_agg(status order by started_at desc nulls last))[1] as last_status,
             (array_agg(status order by started_at desc nulls last)
               filter (where ${sql.unsafe(FINISHED_RUN)}))[1] as last_finished_status,
             max(started_at) as last_started_at,
             round(avg(duration_s) filter (where ${sql.unsafe(FINISHED_RUN)}), 1) as avg_duration_s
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

/**
 * Dernier run dbt COMPLET. Les faits Vélo'v partitionnés ont leur propre petit
 * run horaire (2 modèles) : le dernier run tout court ne représenterait pas
 * l'état du projet. On prend le plus récent des runs d'au moins 80 % de la
 * taille du plus gros run.
 */
function lastFullDbtInvocation(sql: Parameters<Parameters<typeof db>[0]>[0]) {
  return sql`
    with inv as (
      select invocation_id, count(*) as n, max(run_at) as run_at
      from ops.dbt_results group by invocation_id
    )
    select invocation_id from inv
    where n >= 0.8 * (select max(n) from inv)
    order by run_at desc limit 1`;
}

export async function getLastDbtRun() {
  return db(
    (sql) => sql<DbtResult[]>`
      select resource_type, name, model_name, status, failures, execution_time_s, message, run_at
      from ops.dbt_results
      where invocation_id = (${lastFullDbtInvocation(sql)})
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
// Le « C d'abord » ne vaut que pour les bus Chrono : le métro reste A, B, C, D.
const LINE_ORDER = `
  array_position(array['Métro','Funiculaire','Tramway','Bus'], mode_label),
  (mode_label = 'Bus' and line_code ~ '^C') desc,
  coalesce(nullif(regexp_replace(line_code, '\\D', '', 'g'), '')::int, 9999),
  line_code`;

export type TclLine = {
  line_code: string;
  mode_label: "Métro" | "Funiculaire" | "Tramway" | "Bus";
  color_hex: string | null;
  terminus_a: string | null;
  terminus_b: string | null;
};

/**
 * Catégorie de service (dim_tcl_lines.service_category). Seule « reguliere » est
 * le réseau commercial : le référentiel compte aussi ~590 circuits scolaires,
 * des bus relais, des navettes et les lignes interurbaines intégrées.
 */
export type ServiceCategory =
  | "reguliere"
  | "interurbaine"
  | "scolaire"
  | "remplacement"
  | "evenementielle"
  | "a_la_demande";

/** Ordre d'affichage des catégories (réseau régulier d'abord). */
export const SERVICE_CATEGORIES: ServiceCategory[] = [
  "reguliere",
  "interurbaine",
  "scolaire",
  "remplacement",
  "evenementielle",
  "a_la_demande",
];
const CATEGORY_ORDER = `array_position(array[${SERVICE_CATEGORIES.map((c) => `'${c}'`).join(",")}], service_category)`;

export type TclLineOption = TclLine & {
  service_category: ServiceCategory;
  /** nom long GTFS, repli quand le référentiel n'a pas de terminus */
  line_long_name: string | null;
};

export async function getTclLines() {
  return db(
    (sql) => sql<TclLineOption[]>`
      select line_code, mode_label, color_hex, terminus_a, terminus_b,
             service_category, line_long_name
      from marts.dim_tcl_lines
      order by ${sql.unsafe(CATEGORY_ORDER)},
               ${sql.unsafe(LINE_ORDER)}`,
  );
}

export type TclNetworkSummary = {
  /** lignes du réseau régulier, par mode */
  modes: { mode_label: string; n_lines: number }[];
  /** lignes hors réseau régulier (scolaires, bus relais, interurbaines…) */
  others: { service_category: ServiceCategory; n_lines: number }[];
  n_stops: number;
  n_accessible_stops: number;
  n_rail_stops: number;
  n_park_rides: number;
  park_ride_capacity: number;
};

export async function getTclNetworkSummary() {
  return db(async (sql): Promise<TclNetworkSummary> => {
    const [modes, others, stops, parks] = await Promise.all([
      sql<{ mode_label: string; n_lines: number }[]>`
        select mode_label, count(*) as n_lines from marts.dim_tcl_lines
        where service_category = 'reguliere'
        group by mode_label
        order by array_position(array['Métro','Funiculaire','Tramway','Bus'], mode_label)`,
      sql<{ service_category: ServiceCategory; n_lines: number }[]>`
        select service_category, count(*) as n_lines from marts.dim_tcl_lines
        where service_category <> 'reguliere'
        group by service_category
        order by ${sql.unsafe(CATEGORY_ORDER)}`,
      sql<{ n_stops: number; n_accessible_stops: number; n_rail_stops: number }[]>`
        select count(*) as n_stops,
               count(*) filter (where is_accessible) as n_accessible_stops,
               count(*) filter (where is_rail_stop) as n_rail_stops
        from marts.dim_tcl_stops`,
      sql<{ n_park_rides: number; park_ride_capacity: number }[]>`
        select count(*) as n_park_rides, coalesce(sum(capacity), 0) as park_ride_capacity
        from marts.dim_tcl_park_rides`,
    ]);
    return { modes: [...modes], others: [...others], ...stops[0], ...parks[0] };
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

// ── Qualité de l'air ──────────────────────────────────────────────────────
export type AirQuality = {
  observed_at: Date;
  european_aqi: number;
  aqi_label: string;
  pm10_ugm3: number;
  pm2_5_ugm3: number;
  no2_ugm3: number;
  o3_ugm3: number;
  refreshed_at: Date;
};

export async function getAirQualityHourly(days: number) {
  return db(
    (sql) => sql<(Omit<AirQuality, "refreshed_at"> & { observed_at: Date })[]>`
      select observed_at, european_aqi, aqi_label, pm10_ugm3, pm2_5_ugm3, no2_ugm3, o3_ugm3
      from marts.fct_air_quality_hourly
      where observed_at >= now() - make_interval(days => ${days})
      order by observed_at`,
  );
}

export type AirWeatherEffect = {
  factor: "vent" | "pluie";
  bucket: string;
  n_hours: number;
  avg_aqi: number;
  avg_pm2_5: number;
  avg_no2: number;
  aqi_vs_same_hour: number;
  no2_vs_same_hour: number;
};

export async function getAirVsWeather() {
  return db(
    (sql) => sql<AirWeatherEffect[]>`
      select * from marts.mart_air_quality_vs_weather order by factor, bucket`,
  );
}

// ── Prévision Vélo'v ──────────────────────────────────────────────────────
export type VelovForecast = {
  station_number: number;
  station_name: string;
  commune: string | null;
  capacity: number;
  available_bikes: number;
  availability_state: string;
  latitude: number;
  longitude: number;
  has_history: boolean;
  predicted_bikes_1h: number;
  usual_empty_probability_1h: number | null;
  history_days: number | null;
  refreshed_at: Date;
};

export async function getVelovForecast(stationNumber?: number) {
  return db(
    (sql) => sql<VelovForecast[]>`
      select * from marts.live_velov_forecast
      ${stationNumber === undefined ? sql`` : sql`where station_number = ${stationNumber}`}
      order by station_name`,
  );
}

/** Stations qui risquent d'être vides dans l'heure (prévision la plus basse). */
export async function getVelovAtRisk(limit: number) {
  return db(
    (sql) => sql<VelovForecast[]>`
      select * from marts.live_velov_forecast
      where has_history
      order by predicted_bikes_1h, usual_empty_probability_1h desc nulls last
      limit ${limit}`,
  );
}

export type ForecastAccuracy = {
  scope: "global" | "heure";
  hour_of_day: number | null;
  n_predictions: number;
  model_mae: number | null;
  naive_mae: number | null;
  improvement: number | null;
};

export async function getForecastAccuracy() {
  return db(
    (sql) => sql<ForecastAccuracy[]>`
      select * from marts.mart_velov_forecast_accuracy order by scope, hour_of_day`,
  );
}

// ── Retards TCL par heure ─────────────────────────────────────────────────
export type DelayByHour = {
  day_type: "semaine" | "samedi" | "dimanche";
  hour_of_day: number;
  mode_label: string;
  n_trips: number;
  avg_delay_s: number;
  p90_delay_s: number;
  on_time_share: number;
};

export async function getDelayByHour() {
  return db(
    (sql) => sql<DelayByHour[]>`
      select * from marts.mart_tcl_delay_by_hour order by day_type, hour_of_day, mode_label`,
  );
}

// ── Jours particuliers (Fête des Lumières, fériés) ───────────────────────
export type SpecialDayHour = {
  label: string;
  kind: "evenement" | "ferie";
  day: Date;
  hour_of_day: number;
  velov_docked_share: number | null;
  velov_baseline_docked_share: number | null;
  tcl_avg_delay_s: number | null;
  tcl_baseline_delay_s: number | null;
  tcl_trips: number | null;
  baseline_days: number;
};

export async function getSpecialDays() {
  return db(
    (sql) => sql<SpecialDayHour[]>`
      select * from marts.mart_special_days_hourly order by day desc, hour_of_day`,
  );
}

// ── Plateforme (page Architecture) ───────────────────────────────────────
export type PlatformStats = {
  raw_rows: number;
  raw_bytes: number;
  n_datasets: number;
  n_sources: number;
  first_ingested_at: Date | null;
  runs_7d: number;
  runs_success_7d: number;
  tests_total: number;
  tests_passed: number;
  last_dbt_run: Date | null;
};

export async function getPlatformStats() {
  return db(async (sql) => {
    const [row] = await sql<PlatformStats[]>`
      select
        (select coalesce(sum(row_count), 0) from ops.dataset_catalog where layer = 'bronze') as raw_rows,
        (select coalesce(sum(size_bytes), 0) from ops.dataset_catalog) as raw_bytes,
        (select count(*) from ops.dataset_catalog) as n_datasets,
        (select count(*) from ops.dataset_catalog where layer = 'bronze') as n_sources,
        (select min(hour) from marts.fct_velov_network_hourly) as first_ingested_at,
        (select count(*) from ops.pipeline_runs where started_at >= now() - interval '7 days') as runs_7d,
        (select count(*) from ops.pipeline_runs
          where started_at >= now() - interval '7 days' and status = 'SUCCESS') as runs_success_7d,
        (select count(*) from ops.dbt_results r
          where r.resource_type = 'test'
            and r.invocation_id = (${lastFullDbtInvocation(sql)})) as tests_total,
        (select count(*) from ops.dbt_results r
          where r.resource_type = 'test' and r.status = 'pass'
            and r.invocation_id = (${lastFullDbtInvocation(sql)})) as tests_passed,
        (select max(run_at) from ops.dbt_results r
          where r.invocation_id = (${lastFullDbtInvocation(sql)})) as last_dbt_run`;
    return row;
  });
}

/** Documentation dbt statique (générée chaque nuit par l'asset ops/dbt_docs). */
export async function getDbtDocs() {
  return db(async (sql) => {
    const [row] = await sql<{ html: string; generated_at: Date }[]>`
      select html, generated_at from ops.dbt_docs where id = 1`;
    return row ?? null;
  });
}

/** Santé minimale pour les sondes (déploiement, uptime) : base joignable + données fraîches. */
export async function getHealth() {
  return db(async (sql) => {
    const [row] = await sql<{ velov_age_s: number | null; weather_age_s: number | null }[]>`
      select
        extract(epoch from now() - (select refreshed_at from marts.live_velov_summary))::int as velov_age_s,
        extract(epoch from now() - (select refreshed_at from marts.live_weather_current))::int as weather_age_s`;
    return row;
  });
}
