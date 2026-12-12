// Fraîcheur des sources brutes : partagée par /sante et le tableau du live.
import type { DbtResult, JobHealth, SourceFreshness } from "./queries";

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
  eco2mix_regional: 35,
  eco2mix_national: 35,
  fuel_prices_lyon: 65,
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
    // seuls les modèles : les seeds (special_days, weather_codes) ne sont pas des modèles
    models: dbt.filter((r) => r.resource_type === "model").length,
    runAt: dbt[0]?.run_at ?? null,
  };
}

export type JobsSummary = {
  /** runs terminés sur la fenêtre (les runs en cours ne comptent pas) */
  runs: number;
  success: number;
  failures: number;
  running: number;
  /** succès / runs terminés, null sans run terminé */
  successRate: number | null;
  /** jobs dont le DERNIER run terminé a échoué : en panne en ce moment */
  failingJobs: string[];
  /** jobs qui ont échoué (ou été annulés) sur la fenêtre mais dont le dernier run a réussi */
  recoveredJobs: string[];
  /**
   * - ok : tous les runs terminés de la fenêtre ont réussi (donc le dernier de chaque job) ;
   * - recovered : le dernier run de chaque job a réussi, mais des échecs plus tôt ;
   * - failing : au moins un job dont le dernier run a échoué ;
   * - none : aucun run terminé.
   */
  state: "ok" | "recovered" | "failing" | "none";
};

/**
 * Bilan des runs Dagster. « Tous verts » ne doit jamais côtoyer des échecs :
 * un taux de 89 % avec deux échecs n'est pas « tous verts », même si les
 * derniers runs ont réussi.
 */
export function summarizeJobs(jobs: JobHealth[]): JobsSummary {
  const runs = jobs.reduce((s, j) => s + j.n_runs, 0);
  const success = jobs.reduce((s, j) => s + j.n_success, 0);
  const failures = jobs.reduce((s, j) => s + j.n_failure, 0);
  const running = jobs.reduce((s, j) => s + j.n_running, 0);
  const failingJobs = jobs.filter((j) => j.last_finished_status === "FAILURE").map((j) => j.job_name);
  const recoveredJobs = jobs
    .filter((j) => j.n_success < j.n_runs && j.last_finished_status !== "FAILURE")
    .map((j) => j.job_name);
  const state: JobsSummary["state"] =
    runs === 0 ? "none" : failingJobs.length ? "failing" : success < runs ? "recovered" : "ok";
  return {
    runs,
    success,
    failures,
    running,
    successRate: runs ? success / runs : null,
    failingJobs,
    recoveredJobs,
    state,
  };
}
