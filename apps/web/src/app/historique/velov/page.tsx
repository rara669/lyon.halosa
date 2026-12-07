import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { BarChart } from "@/components/charts/BarChart";
import { LineChart } from "@/components/charts/LineChart";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { RangeFilter, readDays, type SearchParams } from "@/components/RangeFilter";
import { getVelovEmptiestStations, getVelovNetworkHourly } from "@/lib/queries";

export const metadata: Metadata = { title: "Historique Vélo'v" };

const OPTIONS = [1, 7, 30];

export default function VelovHistoryPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader eyebrow="Historique · Vélo'v" title="Le pouls du réseau Vélo'v">
        <p>
          Un relevé des ~460 stations toutes les 5 minutes, agrégé par heure. Quand la part de
          vélos en station baisse, c&apos;est que les Lyonnais roulent : on voit les heures de
          pointe se dessiner.
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Chargement…" />}>
          <VelovHistory searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function VelovHistory({ searchParams }: { searchParams: SearchParams }) {
  const days = await readDays(searchParams, OPTIONS, 7);
  const [hours, stations] = await Promise.all([
    getVelovNetworkHourly(days),
    getVelovEmptiestStations(days),
  ]);
  if (!hours || !stations) return <Unavailable />;

  const filter = <RangeFilter basePath="/historique/velov" options={OPTIONS} current={days} />;
  if (hours.length === 0) {
    return (
      <>
        {filter}
        <EmptyState>L&apos;historique se construit : revenez dans une heure.</EmptyState>
      </>
    );
  }

  return (
    <>
      {filter}
      <Card
        title="Part des vélos garés en station"
        subtitle="Vélos en station ÷ (vélos + places libres), moyenne horaire. Plus c'est bas, plus les vélos circulent."
      >
        <LineChart
          caption="Part des vélos garés en station, par heure"
          data={hours}
          x="hour"
          series={[{ key: "docked_share", label: "Part en station", color: "var(--series-1)" }]}
          xFormat={days <= 1 ? "hour" : "date"}
          tooltipXFormat="datetime"
          yFormat="percent"
          area
        />
      </Card>
      <Grid min={420}>
        <Card title="Stations vides" subtitle="Nombre moyen de stations sans aucun vélo, par heure">
          <LineChart
            caption="Nombre moyen de stations vides par heure"
            data={hours}
            x="hour"
            series={[{ key: "avg_empty_stations", label: "Stations vides", color: "var(--series-2)" }]}
            xFormat={days <= 1 ? "hour" : "date"}
            tooltipXFormat="datetime"
            yFormat="int"
            height={220}
          />
        </Card>
        <Card title="Les stations le plus souvent vides" subtitle="Part du temps sans aucun vélo">
          {stations.length > 0 ? (
            <BarChart
              caption="Stations Vélo'v le plus souvent vides"
              rows={stations.map((s) => ({
                label: s.station_name,
                values: { empty: s.empty_share },
              }))}
              series={[{ key: "empty", label: "Part du temps vide", color: "var(--series-2)" }]}
              valueFormat="percent"
            />
          ) : (
            <EmptyState>Pas encore assez de relevés.</EmptyState>
          )}
        </Card>
      </Grid>
    </>
  );
}
