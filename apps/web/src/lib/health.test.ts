import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { computeFreshness, summarizeJobs, summarizePipeline, type SourceHealth } from "./health.ts";
import type { DbtResult, JobHealth, SourceFreshness } from "./queries";

const LOADED = new Date("2026-12-08T19:58:00Z");

/** Ligne de ops.dataset_catalog (âge vu par le catalogue, reconstruit chaque heure). */
const source = (table_name: string, age_minutes: number | null): SourceFreshness => ({
  table_name,
  category: "test",
  last_loaded_at: age_minutes === null ? null : LOADED,
  age_minutes,
  row_count: 10,
  size_bytes: 1024,
});

/** Âge lu en direct dans la table brute (max(ingested_at)). */
const live = (table_name: string, age_minutes: number | null) => ({
  table_name,
  last_loaded_at: age_minutes === null ? null : LOADED,
  age_minutes,
});

const toneOf = (health: SourceHealth[], table: string) =>
  health.find((h) => h.table_name === table)?.tone;

describe("computeFreshness", () => {
  test("a source never collected is neutral, not an alert", () => {
    const [h] = computeFreshness([source("tcl_alerts", null)], []);
    assert.equal(h.tone, "neutral");
    assert.equal(h.label, "Pas encore collectée");
    assert.equal(h.last, null);
  });

  test("live age: good up to the threshold, late up to 3×, stopped beyond", () => {
    // seuil Vélo'v : 15 min
    const rows = [source("velov_stations", 999)];
    const at = (age: number) => computeFreshness(rows, [live("velov_stations", age)])[0];
    assert.equal(at(15).tone, "good");
    assert.equal(at(15).label, "À jour");
    assert.equal(at(16).tone, "warning");
    assert.equal(at(45).label, "En retard");
    assert.equal(at(46).tone, "critical");
    assert.equal(at(46).label, "Arrêtée");
  });

  test("catalogue age tolerates the hourly catalogue lag (no hourly false alarm)", () => {
    // 15 min de seuil + 75 min de décalage du catalogue
    assert.equal(computeFreshness([source("velov_stations", 80)], [])[0].tone, "good");
    assert.equal(computeFreshness([source("velov_stations", 91)], [])[0].tone, "warning");
  });

  test("the live reading wins over the catalogue when present", () => {
    const health = computeFreshness(
      [source("velov_stations", 500), source("weather_forecast", 5)],
      [live("velov_stations", 2), live("weather_forecast", null)],
    );
    assert.equal(toneOf(health, "velov_stations"), "good");
    // pas de lecture live exploitable : on retombe sur le catalogue
    assert.equal(toneOf(health, "weather_forecast"), "good");
    assert.equal(health[1].last, LOADED);
  });

  test("unknown sources are expected daily", () => {
    const at = (age: number) => computeFreshness([source("osm_bars", 0)], [live("osm_bars", age)]);
    assert.equal(at(26 * 60)[0].tone, "good");
    assert.equal(at(26 * 60 + 1)[0].tone, "warning");
  });

  test("keeps the catalogue fields", () => {
    const [h] = computeFreshness([source("air_quality", 10)], []);
    assert.equal(h.row_count, 10);
    assert.equal(h.category, "test");
  });
});

describe("summarizePipeline", () => {
  const result = (resource_type: DbtResult["resource_type"], status: string): DbtResult => ({
    resource_type,
    name: "x",
    model_name: "x",
    status,
    failures: null,
    execution_time_s: 0.1,
    message: null,
    run_at: LOADED,
  });

  test("counts sources, tests and models", () => {
    const health = computeFreshness(
      [source("velov_stations", null), source("air_quality", 10), source("tcl_alerts", 9999)],
      [],
    );
    const summary = summarizePipeline(health, [
      result("model", "success"),
      result("seed", "success"),
      result("test", "pass"),
      result("test", "fail"),
      result("test", "warn"),
    ]);
    assert.deepEqual(summary, {
      sourcesOk: 1,
      sourcesCollected: 2,
      sourcesTotal: 3,
      testsPassed: 1,
      tests: 3,
      models: 1,
      runAt: LOADED,
    });
  });

  test("seeds are not counted as models", () => {
    // 89 modèles + 2 seeds ne font pas « 91 modèles »
    const dbt = [
      ...Array.from({ length: 89 }, () => result("model", "success")),
      result("seed", "success"),
      result("seed", "success"),
      result("test", "pass"),
    ];
    assert.equal(summarizePipeline([], dbt).models, 89);
  });

  test("no dbt run yet", () => {
    const summary = summarizePipeline([], []);
    assert.equal(summary.runAt, null);
    assert.equal(summary.tests, 0);
  });
});

describe("summarizeJobs", () => {
  const job = (
    job_name: string,
    n_runs: number,
    n_success: number,
    last_finished_status: string | null,
    extra: Partial<JobHealth> = {},
  ): JobHealth => ({
    job_name,
    n_runs,
    n_success,
    n_failure: n_runs - n_success,
    n_running: 0,
    last_status: last_finished_status ?? "STARTED",
    last_finished_status,
    last_started_at: LOADED,
    avg_duration_s: 1,
    ...extra,
  });

  test("all runs succeeded: ok", () => {
    const s = summarizeJobs([job("velov_live", 7, 7, "SUCCESS"), job("tcl_rt", 17, 17, "SUCCESS")]);
    assert.equal(s.state, "ok");
    assert.equal(s.successRate, 1);
    assert.deepEqual(s.failingJobs, []);
  });

  test("earlier failures but every latest run succeeded: recovered, never ok", () => {
    // le cas de /sante : 89 % de succès et « tous verts » à côté de « Derniers échecs »
    const s = summarizeJobs([
      job("marts_hourly", 2, 1, "SUCCESS"),
      job("freshness_checks", 3, 2, "SUCCESS"),
      job("tcl_rt", 17, 17, "SUCCESS"),
    ]);
    assert.equal(s.state, "recovered");
    assert.equal(s.failures, 2);
    assert.deepEqual(s.recoveredJobs, ["marts_hourly", "freshness_checks"]);
    assert.deepEqual(s.failingJobs, []);
  });

  test("a job whose latest finished run failed: failing", () => {
    const s = summarizeJobs([job("marts_hourly", 3, 2, "FAILURE"), job("tcl_rt", 5, 5, "SUCCESS")]);
    assert.equal(s.state, "failing");
    assert.deepEqual(s.failingJobs, ["marts_hourly"]);
    assert.deepEqual(s.recoveredJobs, []);
  });

  test("runs in progress are not counted as unsuccessful", () => {
    // n_runs ne compte que les runs terminés ; le run en cours est à part
    const s = summarizeJobs([job("weather_live", 3, 3, "SUCCESS", { n_running: 1, last_status: "STARTED" })]);
    assert.equal(s.state, "ok");
    assert.equal(s.successRate, 1);
    assert.equal(s.running, 1);
  });

  test("a cancelled run is not 'all green'", () => {
    const s = summarizeJobs([job("backup", 2, 1, "SUCCESS", { n_failure: 0 })]);
    assert.equal(s.state, "recovered");
  });

  test("no finished run", () => {
    const s = summarizeJobs([]);
    assert.equal(s.state, "none");
    assert.equal(s.successRate, null);
  });
});
