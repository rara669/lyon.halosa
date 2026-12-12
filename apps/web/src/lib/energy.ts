// Lectures de la page /energie et de l'API /api/energy/* : mix électrique régional
// (RTE éCO2mix), prix à la pompe dans la Métropole, Brent et taux BCE. Les tables
// viennent des marts dbt (pipelines/dbt/models/marts, modèles *power*, *fuel*,
// *brent*, *fx*). Les âges sont calculés par PostgreSQL : aucune horloge n'est lue
// pendant le rendu.
import { db } from "./db";

// ── Mix électrique ────────────────────────────────────────────────────────
export type PowerLive = {
  measured_at: Date;
  consumption_mw: number;
  production_mw: number;
  nuclear_mw: number | null;
  hydro_mw: number | null;
  solar_mw: number | null;
  wind_mw: number | null;
  thermal_mw: number | null;
  bioenergy_mw: number | null;
  pumping_mw: number | null;
  battery_mw: number | null;
  /** solde des échanges physiques : négatif = la région exporte */
  exchanges_mw: number | null;
  low_carbon_share: number | null;
  renewable_share: number | null;
  balance_gap_mw: number | null;
  national_co2_g_per_kwh: number | null;
  estimated_co2_g_per_kwh: number | null;
  data_age_minutes: number;
  refreshed_at: Date;
};

export type PowerQuarter = {
  measured_at: Date;
  consumption_mw: number;
  production_mw: number;
  nuclear_mw: number | null;
  hydro_mw: number | null;
  solar_mw: number | null;
  wind_mw: number | null;
  thermal_mw: number | null;
  exchanges_mw: number | null;
  low_carbon_share: number | null;
  renewable_share: number | null;
  estimated_co2_g_per_kwh: number | null;
  national_co2_g_per_kwh: number | null;
};

export type PowerDay = {
  day: Date;
  n_quarter_hours: number;
  is_complete: boolean;
  consumption_mwh: number;
  production_mwh: number;
  net_imports_mwh: number;
  low_carbon_share: number | null;
  renewable_share: number | null;
  estimated_co2_g_per_kwh: number | null;
  national_co2_g_per_kwh: number | null;
};

export type PowerHour = {
  hour_of_day: number;
  n_days: number;
  avg_low_carbon_share: number | null;
  avg_renewable_share: number | null;
  avg_solar_mw: number | null;
  avg_hydro_mw: number | null;
  avg_estimated_co2_g_per_kwh: number | null;
};

/** Zéro ou une ligne (tableau vide = pas encore de mesure ; null = base indisponible). */
export async function getPowerLive() {
  return db((sql) => sql<PowerLive[]>`select * from marts.live_power_mix`);
}

/** Quarts d'heure des `hours` dernières heures (fait historisé, rafraîchi chaque heure). */
export async function getPowerRecent(hours = 48) {
  return db(
    (sql) => sql<PowerQuarter[]>`
      select measured_at, consumption_mw, production_mw, nuclear_mw, hydro_mw, solar_mw,
             wind_mw, thermal_mw, exchanges_mw, low_carbon_share, renewable_share,
             estimated_co2_g_per_kwh, national_co2_g_per_kwh
      from marts.fct_power_mix_regional
      where measured_at > now() - make_interval(hours => ${hours}::int)
      order by measured_at`,
  );
}

export async function getPowerDaily(days = 30) {
  return db(
    (sql) => sql<PowerDay[]>`
      select day, n_quarter_hours, is_complete, consumption_mwh, production_mwh,
             net_imports_mwh, low_carbon_share, renewable_share, estimated_co2_g_per_kwh,
             national_co2_g_per_kwh
      from marts.mart_power_mix_daily
      where day > current_date - ${days}::int
      order by day`,
  );
}

export async function getPowerByHour() {
  return db(
    (sql) => sql<PowerHour[]>`
      select hour_of_day, n_days, avg_low_carbon_share, avg_renewable_share, avg_solar_mw,
             avg_hydro_mw, avg_estimated_co2_g_per_kwh
      from marts.mart_power_low_carbon_by_hour
      order by hour_of_day`,
  );
}

// ── Carburants ────────────────────────────────────────────────────────────
export const FUEL_CODES = ["gazole", "e10", "sp98", "sp95", "e85", "gplc"] as const;
export type FuelCode = (typeof FUEL_CODES)[number];
export const isFuelCode = (v: string): v is FuelCode => (FUEL_CODES as readonly string[]).includes(v);

export type FuelSummary = {
  fuel_code: FuelCode;
  fuel_label: string;
  n_stations: number;
  n_stale: number;
  median_eur_l: number | null;
  min_eur_l: number | null;
  max_eur_l: number | null;
  last_price_update: Date | null;
  refreshed_at: Date;
  /** âge du dernier relevé du flux (minutes), calculé par la base */
  age_minutes: number;
};

export type FuelStation = {
  station_id: string;
  fuel_code: FuelCode;
  fuel_label: string;
  price_rank: number;
  city: string | null;
  postal_code: string | null;
  address: string | null;
  price_eur_l: number;
  price_updated_at: Date;
  price_age_hours: number;
};

export type FuelVsBrent = {
  price_date: Date;
  fuel_code: FuelCode;
  fuel_label: string;
  n_stations: number;
  lyon_median_eur_l: number;
  is_provisional: boolean;
  brent_date: Date | null;
  brent_usd_per_bbl: number | null;
  brent_eur_per_litre: number | null;
  spread_eur_l: number | null;
  crude_share: number | null;
};

export type Passthrough = {
  fuel_code: FuelCode;
  fuel_label: string;
  lag_weeks: number;
  n_weeks: number;
  n_weeks_up: number;
  n_weeks_down: number;
  correlation: number | null;
  pass_through: number | null;
  pass_through_up: number | null;
  pass_through_down: number | null;
  has_enough_history: boolean;
  has_enough_for_asymmetry: boolean;
};

/** Par carburant : médiane, min et max des prix À JOUR de la Métropole, prix périmés comptés à part. */
export async function getFuelSummary() {
  return db(
    (sql) => sql<FuelSummary[]>`
      select fuel_code, max(fuel_label) as fuel_label,
             count(*) filter (where not is_stale) as n_stations,
             count(*) filter (where is_stale) as n_stale,
             round((percentile_cont(0.5) within group (order by price_eur_l)
                    filter (where not is_stale))::numeric, 3) as median_eur_l,
             min(price_eur_l) filter (where not is_stale) as min_eur_l,
             max(price_eur_l) filter (where not is_stale) as max_eur_l,
             max(price_updated_at) as last_price_update,
             max(refreshed_at) as refreshed_at,
             round(extract(epoch from now() - max(refreshed_at)) / 60) as age_minutes
      from marts.live_fuel_prices
      group by fuel_code
      order by min(fuel_order)`,
  );
}

/** Les `perFuel` stations les moins chères (prix à jour) de chaque carburant. */
export async function getFuelCheapest(perFuel = 3, fuel?: FuelCode) {
  return db(
    (sql) => sql<FuelStation[]>`
      select station_id, fuel_code, fuel_label, price_rank, city, postal_code, address,
             price_eur_l, price_updated_at, price_age_hours
      from (
        select *, row_number() over (partition by fuel_code order by price_rank, station_id) as n
        from marts.live_fuel_prices
        where price_rank is not null
          ${fuel ? sql`and fuel_code = ${fuel}` : sql``}
      ) ranked
      where n <= ${perFuel}
      order by fuel_order, n`,
  );
}

export async function getFuelVsBrent(days = 120, fuel?: FuelCode) {
  return db(
    (sql) => sql<FuelVsBrent[]>`
      select price_date, fuel_code, fuel_label, n_stations, lyon_median_eur_l, is_provisional,
             brent_date, brent_usd_per_bbl, brent_eur_per_litre, spread_eur_l, crude_share
      from marts.mart_fuel_vs_brent_daily
      where price_date > current_date - ${days}::int
        ${fuel ? sql`and fuel_code = ${fuel}` : sql``}
      order by price_date, fuel_code`,
  );
}

export async function getPassthrough(fuel?: FuelCode) {
  return db(
    (sql) => sql<Passthrough[]>`
      select fuel_code, fuel_label, lag_weeks, n_weeks, n_weeks_up, n_weeks_down, correlation,
             pass_through, pass_through_up, pass_through_down, has_enough_history,
             has_enough_for_asymmetry
      from marts.mart_fuel_passthrough
      ${fuel ? sql`where fuel_code = ${fuel}` : sql``}
      order by fuel_code, lag_weeks`,
  );
}

// ── Brent et change ───────────────────────────────────────────────────────
export type BrentDay = {
  price_date: Date;
  usd_per_bbl: number;
  usd_per_eur: number | null;
  eur_per_litre: number | null;
};

export type BrentLatest = BrentDay & {
  fx_date: Date | null;
  loaded_at: Date;
  /** jours écoulés depuis la cotation (l'EIA publie avec quelques jours de retard) */
  age_days: number;
  usd_per_bbl_30d_ago: number | null;
};

export async function getBrentDaily(days = 365) {
  return db(
    (sql) => sql<BrentDay[]>`
      select price_date, usd_per_bbl, usd_per_eur, eur_per_litre
      from marts.fct_brent_daily
      where price_date > current_date - ${days}::int
      order by price_date`,
  );
}

/** Zéro ou une ligne : la dernière cotation, et celle d'il y a 30 jours pour la tendance. */
export async function getBrentLatest() {
  return db(
    (sql) => sql<BrentLatest[]>`
      select b.price_date, b.usd_per_bbl, b.usd_per_eur, b.eur_per_litre, b.fx_date, b.loaded_at,
             current_date - b.price_date as age_days,
             (select p.usd_per_bbl from marts.fct_brent_daily p
              where p.price_date <= b.price_date - 30
              order by p.price_date desc limit 1) as usd_per_bbl_30d_ago
      from marts.fct_brent_daily b
      order by b.price_date desc
      limit 1`,
  );
}
