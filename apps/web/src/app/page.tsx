import Link from "next/link";
import { Suspense } from "react";
import { Card, EmptyState, Unavailable } from "@/components/Card";
import { LiveDashboard } from "@/components/live/LiveDashboard";
import { Band, Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { fmtDateTime } from "@/lib/format";
import { computeFreshness, summarizePipeline } from "@/lib/health";
import {
  getLastDbtRun,
  getLiveData,
  getLiveFreshness,
  getNightlifeByZone,
  getRailLines,
  getRailTraces,
  getSourceFreshness,
  getUpcomingNightlifeEvents,
} from "@/lib/queries";
import styles from "./home.module.css";

export default function Home() {
  return (
    <>
      <PageHeader title="Lyon, en ce moment">
        <p>
          Météo, Vélo&apos;v, trafic TCL et qualité de l&apos;air, collectés en continu depuis
          l&apos;open data par une chaîne <strong>Dagster → PostgreSQL → dbt</strong>. Chaque
          ligne du tableau indique l&apos;heure de son dernier relevé.
        </p>
      </PageHeader>
      <Suspense
        fallback={
          <Band>
            <div className={styles.boardSkeleton} aria-busy="true">
              Chargement du tableau…
            </div>
          </Band>
        }
      >
        <LiveSection />
      </Suspense>
      <PageBody>
        <Grid min={380}>
          <Suspense fallback={<Card title="Ce soir à Lyon">…</Card>}>
            <TonightSection />
          </Suspense>
          <Card title="Sous le capot" subtitle="Comment ces chiffres arrivent ici">
            <ol className={styles.pipeline}>
              <li>
                <span className={styles.step}>Ingestion</span>
                <p>
                  Des assets Dagster interrogent les API à leur rythme, de 2&nbsp;minutes à
                  1&nbsp;heure selon la source, et stockent les réponses brutes
                  (<code>raw.*</code>).
                </p>
              </li>
              <li>
                <span className={styles.step}>Transformation</span>
                <p>
                  dbt type, nettoie et historise (<code>staging</code> → <code>marts</code>), avec
                  des tests de qualité à chaque run.
                </p>
              </li>
              <li>
                <span className={styles.step}>Exposition</span>
                <p>Ce site lit les tables «&nbsp;gold&nbsp;» avec un rôle en lecture seule.</p>
              </li>
            </ol>
            <p className={styles.links}>
              <Link href="/sante">Santé des pipelines</Link>
              <Link href="/catalogue">Catalogue des données</Link>
              <Link href="/architecture">Architecture</Link>
            </p>
          </Card>
        </Grid>
      </PageBody>
    </>
  );
}

async function LiveSection() {
  const [live, railLines, railTraces, sources, liveFresh, dbt] = await Promise.all([
    getLiveData(),
    getRailLines(),
    getRailTraces(),
    getSourceFreshness(),
    getLiveFreshness(),
    getLastDbtRun(),
  ]);
  if (!live)
    return (
      <PageBody>
        <Unavailable />
      </PageBody>
    );
  const pipeline =
    sources && liveFresh && dbt ? summarizePipeline(computeFreshness(sources, liveFresh), dbt) : null;
  return (
    <LiveDashboard
      initial={live}
      railLines={railLines ?? []}
      railTraces={railTraces ?? []}
      pipeline={pipeline}
    />
  );
}

async function TonightSection() {
  const [events, zones] = await Promise.all([
    getUpcomingNightlifeEvents(6),
    getNightlifeByZone(),
  ]);
  if (!events || !zones) return <Unavailable />;
  const top = zones.slice(0, 5);
  const max = Math.max(...top.map((z) => z.n_venues), 1);

  return (
    <Card title="Ce soir à Lyon" subtitle={"Vie nocturne\u00a0: événements à venir et quartiers animés"}>
      {events.length > 0 ? (
        <ul className={styles.events}>
          {events.map((e) => (
            <li key={e.occurrence_id}>
              <span className={styles.when}>{fmtDateTime(e.begins_at)}</span>
              <a href={e.url} target="_blank" rel="noreferrer">
                {e.title}
              </a>
              <span className={styles.where}>{[e.venue_name, e.zone_name].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState label="Pas encore branché">
          Les événements OpenAgenda apparaîtront ici dès que la clé <code>OPENAGENDA_KEY</code>{" "}
          sera configurée.
        </EmptyState>
      )}
      {top.length > 0 && (
        <>
          <h3 className={styles.subhead}>Quartiers les plus denses en bars et clubs</h3>
          <ul className={styles.zones}>
            {top.map((z) => (
              <li key={z.zone_name}>
                <span>{z.zone_name}</span>
                <span className={styles.zoneBar} style={{ "--w": z.n_venues / max } as React.CSSProperties} />
                <span className={styles.zoneN}>{z.n_venues}</span>
              </li>
            ))}
          </ul>
          <p className={styles.links}>
            <Link href="/analyses#vie-nocturne">Voir l&apos;analyse complète</Link>
          </p>
        </>
      )}
    </Card>
  );
}
