import Link from "next/link";
import { Suspense } from "react";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { LiveDashboard } from "@/components/live/LiveDashboard";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { fmtDateTime } from "@/lib/format";
import { getLiveData, getNightlifeByZone, getRailLines, getRailTraces, getUpcomingNightlifeEvents } from "@/lib/queries";
import styles from "./home.module.css";

export default function Home() {
  return (
    <>
      <PageHeader eyebrow="Live · Métropole de Lyon" title="Lyon, en ce moment">
        <p>
          Météo, Vélo&apos;v et trafic TCL collectés en continu depuis l&apos;open data, transformés
          par une chaîne <strong>Dagster → PostgreSQL → dbt</strong> et affichés ici en direct.
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Chargement des données live…" />}>
          <LiveSection />
        </Suspense>
        <Grid min={380}>
          <Suspense fallback={<CardSkeleton title="Ce soir à Lyon" />}>
            <TonightSection />
          </Suspense>
          <Card title="Sous le capot" subtitle="Comment ces chiffres arrivent ici">
            <ol className={styles.pipeline}>
              <li>
                <strong>Ingestion</strong> — des assets Dagster interrogent les API toutes les 2 à
                15 minutes et stockent les réponses brutes (<code>raw.*</code>).
              </li>
              <li>
                <strong>Transformation</strong> — dbt type, nettoie et historise (
                <code>staging</code> → <code>marts</code>), avec des tests de qualité à chaque run.
              </li>
              <li>
                <strong>Exposition</strong> — ce site lit les tables « gold » en lecture seule.
              </li>
            </ol>
            <p className={styles.links}>
              <Link href="/catalogue">Explorer le catalogue</Link> ·{" "}
              <Link href="/sante">Santé des pipelines</Link>
            </p>
          </Card>
        </Grid>
      </PageBody>
    </>
  );
}

async function LiveSection() {
  const [live, railLines, railTraces] = await Promise.all([
    getLiveData(),
    getRailLines(),
    getRailTraces(),
  ]);
  if (!live) return <Unavailable />;
  return (
    <LiveDashboard initial={live} railLines={railLines ?? []} railTraces={railTraces ?? []} />
  );
}

async function TonightSection() {
  const [events, zones] = await Promise.all([
    getUpcomingNightlifeEvents(6),
    getNightlifeByZone(),
  ]);
  if (!events || !zones) return <Unavailable />;
  const top = zones.slice(0, 3);

  return (
    <Card title="Ce soir à Lyon" subtitle="Vie nocturne : événements à venir et quartiers animés">
      {events.length > 0 ? (
        <ul className={styles.events}>
          {events.map((e) => (
            <li key={e.occurrence_id}>
              <span className={`${styles.when} tabular`}>{fmtDateTime(e.begins_at)}</span>
              <a href={e.url} target="_blank" rel="noreferrer">
                {e.title}
              </a>
              <span className={styles.where}>{[e.venue_name, e.zone_name].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>
          Aucun événement à venir pour l&apos;instant (source OpenAgenda à configurer avec{" "}
          <code>OPENAGENDA_KEY</code>).
        </EmptyState>
      )}
      {top.length > 0 && (
        <p className={styles.links}>
          Quartiers les plus denses en bars et clubs :{" "}
          {top.map((z) => `${z.zone_name} (${z.n_venues})`).join(", ")}.{" "}
          <Link href="/analyses#vie-nocturne">Voir l&apos;analyse</Link>
        </p>
      )}
    </Card>
  );
}
