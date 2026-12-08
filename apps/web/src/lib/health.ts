// Fraîcheur des sources brutes : partagée par /sante et le tableau du live.
import type { DbtResult, SourceFreshness } from "./queries";

/**
 * Délai au-delà duquel une source est considérée en retard (minutes) :
 * ~2× sa fréquence de collecte, pour absorber un run raté. Défaut : quotidien.
 */
const EXPECTED_MINUTES: Record<string, number> = {
  tcl_alerts: 10,
  tcl_passages: 10,
  tcl_rt_alerts: 10,
  tcl_rt_vehicles: 10,
  tcl_rt_trip_updates: 10,
  velov_stations: 15,
  weather_forecast: 35,
  air_quality: 130,
};
const DAILY = 26 * 60;
/** Le catalogue (ops.dataset_catalog) n'est reconstruit qu'à chaque run dbt horaire. */
const CATALOG_LAG = 75;

export type FreshnessTone = "good" | "warning" | "critical" | "neutral";

export type SourceHealth = SourceFreshness & {
  last: Date | null;
  tone: FreshnessTone;
  label: string;
};

export function computeFreshness(
  sources: SourceFreshness[],
  live: { table_name: string; last_loaded_at: Date | null; age_minutes: number | null }[],
): SourceHealth[] {
  // L'âge est calculé par PostgreSQL (now()) : pas d'horloge lue pendant le rendu.
  const liveByTable = new Map(live.map((l) => [l.table_name, l]));
  return sources.map((s) => {
    const l = liveByTable.get(s.table_name);
    const fresh = l?.last_loaded_at ? l : s;
    const age = fresh.age_minutes;
    const base = EXPECTED_MINUTES[s.table_name] ?? DAILY;
    // âge lu dans le catalogue : on tolère son décalage, sinon fausse alerte toutes les heures
    const expected = l?.last_loaded_at ? base : base + CATALOG_LAG;
    let tone: FreshnessTone = "neutral";
    let label = "Pas encore collectée";
    if (fresh.last_loaded_at && age !== null) {
      tone = age <= expected ? "good" : age <= expected * 3 ? "warning" : "critical";
      label = tone === "good" ? "À jour" : tone === "warning" ? "En retard" : "Arrêtée";
    }
    return { ...s, last: fresh.last_loaded_at, tone, label };
  });
}

export type PipelineSummary = {
  sourcesOk: number;
  sourcesCollected: number;
  sourcesTotal: number;
  testsPassed: number;
  tests: number;
  models: number;
  runAt: Date | null;
};

export function summarizePipeline(health: SourceHealth[], dbt: DbtResult[]): PipelineSummary {
  const tests = dbt.filter((r) => r.resource_type === "test");
  return {
    sourcesOk: health.filter((h) => h.tone === "good").length,
    sourcesCollected: health.filter((h) => h.tone !== "neutral").length,
    sourcesTotal: health.length,
    testsPassed: tests.filter((t) => t.status === "pass").length,
    tests: tests.length,
    models: dbt.filter((r) => r.resource_type !== "test").length,
    runAt: dbt[0]?.run_at ?? null,
  };
}
