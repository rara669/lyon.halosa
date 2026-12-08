import type { Metadata } from "next";
import { Suspense } from "react";
import { Ago } from "@/components/Ago";
import { Board, type BoardRow } from "@/components/board/Board";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { Grid, PageBody, PageHeader, Section } from "@/components/PageHeader";
import { StatusDot } from "@/components/StatTile";
import { fmtBytes, fmtDateTime, fmtNumber, fmtPercent, fmtTime } from "@/lib/format";
import { computeFreshness } from "@/lib/health";
import {
  getJobHealth,
  getLastDbtRun,
  getLiveFreshness,
  getRecentFailures,
  getSourceFreshness,
} from "@/lib/queries";
import styles from "./sante.module.css";

export const metadata: Metadata = { title: "Santé des pipelines" };

const JOB_LABELS: Record<string, string> = {
  velov_live: "Vélo'v (5 min)",
  weather_live: "Météo + runs (15 min)",
  tcl_live: "TCL officiel, Grand Lyon (2 min)",
  tcl_rt: "TCL GTFS-RT, bus-tracker (2 min)",
  freshness_checks: "Contrôles de fraîcheur (10 min)",
  air_quality: "Qualité de l'air (1 h)",
  velov_facts: "Faits Vélo'v partitionnés (1 h)",
  marts_hourly: "dbt + catalogue (1 h)",
  daily_refresh: "Référentiels & purge (quotidien)",
};

export default function SantePage() {
  return (
    <>
      <PageHeader
        title="Santé des pipelines"
        board={
          <Suspense fallback={null}>
            <HealthBoard />
          </Suspense>
        }
      >
        <p>
          Fraîcheur de chaque source, taux de succès des jobs Dagster sur 24 h et résultat du
          dernier run dbt (modèles et tests de qualité). Une source en panne s&apos;affiche ici,
          elle n&apos;est jamais masquée.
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

async function loadHealth() {
  const [sources, live, jobs, failures, dbt] = await Promise.all([
    getSourceFreshness(),
    getLiveFreshness(),
    getJobHealth(),
    getRecentFailures(),
    getLastDbtRun(),
  ]);
  if (!sources || !live || !jobs || !failures || !dbt) return null;
  const freshness = computeFreshness(sources, live);
  const tests = dbt.filter((r) => r.resource_type === "test");
  const models = dbt.filter((r) => r.resource_type !== "test");
  return { freshness, jobs, failures, dbt, tests, models };
}

/** Tableau du bandeau : la plateforme, comme un tableau de départs. */
async function HealthBoard() {
  const h = await loadHealth();
  if (!h) return null;
  const { freshness, jobs, dbt, tests, models } = h;
  const ok = freshness.filter((f) => f.tone === "good").length;
  const collected = freshness.filter((f) => f.tone !== "neutral").length;
  const late = freshness.filter((f) => f.tone === "warning" || f.tone === "critical").length;
  const totalRuns = jobs.reduce((s, j) => s + j.n_runs, 0);
  const totalSuccess = jobs.reduce((s, j) => s + j.n_success, 0);
  const failing = jobs.filter((j) => j.last_status === "FAILURE");
  const testsPassed = tests.filter((t) => t.status === "pass").length;
  const lastLoad = freshness.map((f) => f.last).filter(Boolean).sort((a, b) => +new Date(b!) - +new Date(a!))[0];
  const rows: BoardRow[] = [
    {
      key: "sources",
      time: lastLoad,
      label: "Sources à jour",
      value: `${ok}/${freshness.length}`,
      detail: `${collected - ok} en retard · ${freshness.length - collected} pas encore collectées`,
      state: late ? { tone: "late", label: `${late} en retard` } : { tone: "ok", label: "À jour" },
    },
    {
      key: "runs",
      time: jobs
        .map((j) => j.last_started_at)
        .filter((d): d is Date => d != null)
        .sort((a, b) => +new Date(b) - +new Date(a))[0],
      label: "Runs Dagster réussis, 24 h",
      value: totalRuns ? fmtPercent(totalSuccess / totalRuns, 1) : "––",
      detail: `${fmtNumber(totalSuccess)} sur ${fmtNumber(totalRuns)} runs`,
      state: failing.length
        ? { tone: "late", label: `${failing.length} job${failing.length > 1 ? "s" : ""} en échec` }
        : { tone: "ok", label: "Tous verts" },
    },
    {
      key: "tests",
      time: dbt[0]?.run_at,
      label: "Tests de qualité dbt",
      value: tests.length ? `${testsPassed}/${tests.length}` : "––",
      detail: `${models.length} modèles construits au dernier run complet`,
      state:
        tests.length && testsPassed === tests.length
          ? { tone: "ok", label: "Tests OK" }
          : { tone: "late", label: "Tests KO" },
    },
  ];
  return <Board rows={rows} caption="État de la plateforme" />;
}

async function Health() {
  const h = await loadHealth();
  if (!h) return <Unavailable />;
  const { freshness, jobs, failures, dbt, tests, models } = h;
  const problems = dbt.filter((r) => !["pass", "success"].includes(r.status));

  return (
    <>
      <Section
        id="sources"
        title="Sources"
        lede="Dernier chargement de chaque table brute (raw.*), avec un seuil de retard propre à la fréquence de collecte."
      >
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Relevé</th>
                <th scope="col">Table</th>
                <th scope="col">Domaine</th>
                <th scope="col">Dernier chargement</th>
                <th scope="col" className={styles.num}>
                  Volume
                </th>
                <th scope="col" className={styles.num}>
                  État
                </th>
              </tr>
            </thead>
            <tbody>
              {freshness.map((f) => (
                <tr key={f.table_name}>
                  <td className={styles.time}>{f.last ? fmtTime(f.last) : "––:––"}</td>
                  <th scope="row" className="mono">
                    raw.{f.table_name}
                  </th>
                  <td className={styles.muted}>{f.category}</td>
                  <td className={styles.muted}>{f.last ? <Ago date={f.last} /> : "jamais"}</td>
                  <td className={styles.num}>{fmtBytes(f.size_bytes)}</td>
                  <td className={styles.num}>
                    <span className={`${styles.state} ${styles[f.tone]}`}>
                      {f.tone === "neutral" ? "Pas encore" : f.label}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        id="orchestration"
        title="Orchestration et qualité"
        lede="Runs Dagster planifiés sur 24 h et dernier run complet de dbt (modèles, contrats et tests)."
      >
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
                    <th scope="col" className={styles.num}>
                      Succès
                    </th>
                    <th scope="col">Dernier run</th>
                    <th scope="col" className={styles.num}>
                      Durée moy.
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((j) => (
                    <tr key={j.job_name}>
                      <td>{JOB_LABELS[j.job_name] ?? j.job_name}</td>
                      <td className={styles.num}>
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
                      <td className={styles.num}>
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
            <dl className={styles.facts}>
              <div>
                <dt>Run complet</dt>
                <dd>{fmtDateTime(dbt[0].run_at)}</dd>
              </div>
              <div>
                <dt>Modèles construits</dt>
                <dd>{fmtNumber(models.length)}</dd>
              </div>
              <div>
                <dt>Tests réussis</dt>
                <dd>
                  {fmtNumber(tests.length)} sur {fmtNumber(tests.length)}
                </dd>
              </div>
              <div>
                <dt>Contrats de colonnes</dt>
                <dd>
                  vérifiés sur les modèles <code>live_*</code>
                </dd>
              </div>
            </dl>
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
      </Section>
    </>
  );
}
