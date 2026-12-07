import type { Metadata } from "next";
import { Suspense } from "react";
import { Ago } from "@/components/Ago";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { StatRow, StatTile, StatusDot } from "@/components/StatTile";
import { fmtBytes, fmtDateTime, fmtNumber, fmtPercent } from "@/lib/format";
import {
  getJobHealth,
  getLastDbtRun,
  getLiveFreshness,
  getRecentFailures,
  getSourceFreshness,
} from "@/lib/queries";
import styles from "./sante.module.css";

export const metadata: Metadata = { title: "Santé des pipelines" };

// Délai au-delà duquel une source est considérée en retard (minutes) :
// ~2× sa fréquence de collecte, pour absorber un run raté.
const EXPECTED_MINUTES: Record<string, number> = {
  tcl_alerts: 10,
  tcl_passages: 10,
  velov_stations: 15,
  weather_forecast: 35,
  tcl_stops: 26 * 60,
  tcl_lines: 26 * 60,
  geo_zones: 26 * 60,
  osm_nightlife: 26 * 60,
  events_openagenda: 26 * 60,
  weather_archive: 26 * 60,
};

const JOB_LABELS: Record<string, string> = {
  velov_live: "Vélo'v (5 min)",
  weather_live: "Météo + runs (15 min)",
  tcl_live: "TCL temps réel (2 min)",
  marts_hourly: "dbt + catalogue (1 h)",
  daily_refresh: "Référentiels & purge (quotidien)",
};

export default function SantePage() {
  return (
    <>
      <PageHeader eyebrow="Observabilité" title="Santé des pipelines">
        <p>
          Fraîcheur de chaque source, taux de succès des jobs Dagster sur 24 h et résultat du
          dernier run dbt (modèles et tests de qualité).
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Chargement…" />}>
          <Health />
        </Suspense>
      </PageBody>
    </>
  );
}

type Tone = "good" | "warning" | "critical" | "neutral";

async function Health() {
  const [sources, live, jobs, failures, dbt] = await Promise.all([
    getSourceFreshness(),
    getLiveFreshness(),
    getJobHealth(),
    getRecentFailures(),
    getLastDbtRun(),
  ]);
  if (!sources || !live || !jobs || !failures || !dbt) return <Unavailable />;
  // L'âge est calculé par PostgreSQL (now()) : pas d'horloge lue pendant le rendu.
  const liveByTable = new Map(live.map((l) => [l.table_name, l]));
  const freshness = sources.map((s) => {
    const fresh = liveByTable.get(s.table_name)?.last_loaded_at ? liveByTable.get(s.table_name)! : s;
    const last = fresh.last_loaded_at;
    const age = fresh.age_minutes;
    const expected = EXPECTED_MINUTES[s.table_name] ?? 26 * 60;
    let tone: Tone = "neutral";
    let label = "Pas encore collectée";
    if (last && age !== null) {
      tone = age <= expected ? "good" : age <= expected * 3 ? "warning" : "critical";
      label = tone === "good" ? "À jour" : tone === "warning" ? "En retard" : "Arrêtée";
    }
    return { ...s, last, tone, label };
  });

  const tests = dbt.filter((r) => r.resource_type === "test");
  const models = dbt.filter((r) => r.resource_type !== "test");
  const testsPassed = tests.filter((t) => t.status === "pass").length;
  const testsWarn = tests.filter((t) => t.status === "warn").length;
  const problems = dbt.filter((r) => !["pass", "success"].includes(r.status));
  const totalRuns = jobs.reduce((s, j) => s + j.n_runs, 0);
  const totalSuccess = jobs.reduce((s, j) => s + j.n_success, 0);

  return (
    <>
      <Card title="Vue d'ensemble">
        <StatRow>
          <StatTile
            label="Sources à jour"
            value={`${freshness.filter((f) => f.tone === "good").length} / ${freshness.length}`}
          />
          <StatTile
            label="Runs réussis (24 h)"
            value={totalRuns ? fmtPercent(totalSuccess / totalRuns, 1) : "–"}
            detail={`${fmtNumber(totalRuns)} runs`}
          />
          <StatTile
            label="Tests dbt réussis"
            value={tests.length ? `${testsPassed} / ${tests.length}` : "–"}
            detail={testsWarn ? `${testsWarn} avertissement(s)` : undefined}
          />
          <StatTile
            label="Dernier run dbt"
            value={dbt[0] ? <Ago date={dbt[0].run_at} /> : "–"}
            detail={`${models.length} modèles construits`}
          />
        </StatRow>
      </Card>

      <Card title="Fraîcheur des sources" subtitle="Dernier chargement de chaque table brute">
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">État</th>
                <th scope="col">Dernier chargement</th>
                <th scope="col">Volume</th>
              </tr>
            </thead>
            <tbody>
              {freshness.map((f) => (
                <tr key={f.table_name}>
                  <td className="mono">raw.{f.table_name}</td>
                  <td>
                    <StatusDot tone={f.tone}>{f.label}</StatusDot>
                  </td>
                  <td>{f.last ? <Ago date={f.last} /> : "–"}</td>
                  <td className="tabular">{fmtBytes(f.size_bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Grid min={420}>
        <Card title="Jobs Dagster, dernières 24 h">
          {jobs.length === 0 ? (
            <EmptyState>Aucun run planifié sur les dernières 24 h.</EmptyState>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Job</th>
                    <th scope="col">Succès</th>
                    <th scope="col">Dernier run</th>
                    <th scope="col">Durée moy.</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((j) => (
                    <tr key={j.job_name}>
                      <td>{JOB_LABELS[j.job_name] ?? j.job_name}</td>
                      <td className="tabular">
                        {j.n_success} / {j.n_runs}
                      </td>
                      <td>
                        <StatusDot
                          tone={
                            j.last_status === "SUCCESS"
                              ? "good"
                              : j.last_status === "FAILURE"
                                ? "critical"
                                : "neutral"
                          }
                        >
                          {j.last_status === "SUCCESS"
                            ? "Succès"
                            : j.last_status === "FAILURE"
                              ? "Échec"
                              : "En cours"}
                        </StatusDot>
                      </td>
                      <td className="tabular">
                        {j.avg_duration_s == null ? "–" : `${fmtNumber(j.avg_duration_s, 1)} s`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {failures.length > 0 && (
            <div className={styles.failures}>
              <h3>Derniers échecs</h3>
              <ul>
                {failures.map((f) => (
                  <li key={f.run_id}>
                    <span className="mono">{f.run_id.slice(0, 8)}</span> ·{" "}
                    {JOB_LABELS[f.job_name] ?? f.job_name} · {fmtDateTime(f.started_at)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card title="Dernier run dbt" subtitle="Modèles construits et tests de qualité des données">
          {dbt.length === 0 ? (
            <EmptyState>Aucun run dbt enregistré.</EmptyState>
          ) : problems.length === 0 ? (
            <EmptyState>
              <StatusDot tone="good">
                {models.length} modèles construits et {tests.length} tests réussis.
              </StatusDot>
            </EmptyState>
          ) : (
            <ul className={styles.problems}>
              {problems.map((p) => (
                <li key={`${p.resource_type}-${p.name}`}>
                  <StatusDot tone={p.status === "warn" ? "warning" : "critical"}>
                    <span className="mono">{p.name}</span>
                  </StatusDot>
                  <p className={styles.muted}>
                    {p.status} · {p.model_name}
                    {p.failures ? ` · ${p.failures} ligne(s) en défaut` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Grid>
    </>
  );
}
