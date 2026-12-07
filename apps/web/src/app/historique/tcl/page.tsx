import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { LineChart } from "@/components/charts/LineChart";
import { PageBody, PageHeader } from "@/components/PageHeader";
import { RangeFilter, readDays, type SearchParams } from "@/components/RangeFilter";
import { getTclDisruptionsHourly } from "@/lib/queries";

export const metadata: Metadata = { title: "Historique TCL" };

const OPTIONS = [1, 7, 30];

export default function TclHistoryPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader eyebrow="Historique · TCL" title="Les perturbations du réseau TCL">
        <p>
          Les alertes trafic sont relevées toutes les 2 minutes ; on garde, pour chaque heure, le
          nombre moyen d&apos;alertes actives et de lignes touchées.
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Chargement…" />}>
          <TclHistory searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function TclHistory({ searchParams }: { searchParams: SearchParams }) {
  const days = await readDays(searchParams, OPTIONS, 7);
  const hours = await getTclDisruptionsHourly(days);
  if (!hours) return <Unavailable />;

  const filter = <RangeFilter basePath="/historique/tcl" options={OPTIONS} current={days} />;
  if (hours.length === 0) {
    return (
      <>
        {filter}
        <EmptyState>
          Pas encore de données : le temps réel TCL s&apos;active avec un compte data.grandlyon.com
          (<code>GRANDLYON_USER</code> / <code>GRANDLYON_PASSWORD</code>).
        </EmptyState>
      </>
    );
  }

  return (
    <>
      {filter}
      <Card title="Alertes actives" subtitle="Nombre moyen d'alertes en cours, par heure">
        <LineChart
          caption="Nombre moyen d'alertes TCL actives par heure"
          data={hours}
          x="hour"
          series={[
            { key: "avg_active_alerts", label: "Toutes lignes", color: "var(--series-1)" },
            { key: "avg_rail_alerts", label: "Métro, tram, funiculaire", color: "var(--series-2)" },
          ]}
          xFormat={days <= 1 ? "hour" : "date"}
          tooltipXFormat="datetime"
          yFormat="dec1"
        />
      </Card>
      <Card title="Lignes touchées" subtitle="Nombre moyen de lignes concernées par au moins une alerte">
        <LineChart
          caption="Nombre moyen de lignes TCL touchées par heure"
          data={hours}
          x="hour"
          series={[{ key: "avg_lines_affected", label: "Lignes touchées", color: "var(--series-1)" }]}
          xFormat={days <= 1 ? "hour" : "date"}
          tooltipXFormat="datetime"
          yFormat="dec1"
          height={200}
          area
        />
      </Card>
    </>
  );
}
