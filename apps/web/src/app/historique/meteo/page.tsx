import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { LineChart } from "@/components/charts/LineChart";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { RangeFilter, readDays, type SearchParams } from "@/components/RangeFilter";
import { Board } from "@/components/board/Board";
import { fmtDate, fmtNumber } from "@/lib/format";
import { getWeatherDaily } from "@/lib/queries";

export const metadata: Metadata = { title: "Historique météo" };

const OPTIONS = [30, 90, 365];

export default function MeteoHistoryPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader
        title="Un an de météo à Lyon"
        board={
          <Suspense fallback={null}>
            <MeteoBoard searchParams={searchParams} />
          </Suspense>
        }
      >
        <p>
          Relevés horaires Open-Meteo, complétés chaque nuit par la réanalyse ERA5 (plus fiable,
          publiée avec ~5 jours de retard), agrégés par jour.
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Chargement…" />}>
          <MeteoHistory searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function MeteoHistory({ searchParams }: { searchParams: SearchParams }) {
  const days = await readDays(searchParams, OPTIONS, 90);
  const rows = await getWeatherDaily(days);
  if (!rows) return <Unavailable />;

  const filter = <RangeFilter basePath="/historique/meteo" options={OPTIONS} current={days} />;
  if (rows.length === 0) {
    return (
      <>
        {filter}
        <EmptyState>Pas encore d&apos;historique : l&apos;archive est chargée chaque nuit.</EmptyState>
      </>
    );
  }

  return (
    <>
      {filter}
      <Grid min={420}>
        <Card title="Températures quotidiennes" subtitle="Minimum et maximum de chaque journée">
          <LineChart
            caption="Températures minimales et maximales quotidiennes"
            data={rows}
            x="day"
            series={[
              { key: "temperature_min_c", label: "Minimum", color: "var(--series-1)" },
              { key: "temperature_max_c", label: "Maximum", color: "var(--series-2)" },
            ]}
            xFormat="date"
            yFormat="celsius"
          />
        </Card>
        <Card title="Précipitations quotidiennes" subtitle="Cumul de pluie par jour (mm)">
          <ColumnChart
            caption="Cumul de précipitations par jour"
            data={rows.map((r) => ({ label: fmtDate(r.day), value: r.precipitation_sum_mm }))}
            valueLabel="Pluie"
            valueFormat="mm"
            height={240}
          />
        </Card>
      </Grid>
    </>
  );
}

/** Tableau du bandeau : la période choisie, résumée en relevés. */
async function MeteoBoard({ searchParams }: { searchParams: SearchParams }) {
  const days = await readDays(searchParams, OPTIONS, 90);
  const rows = await getWeatherDaily(days);
  if (!rows || rows.length === 0) return null;
  const avg = rows.reduce((s, r) => s + r.temperature_avg_c, 0) / rows.length;
  const rain = rows.reduce((s, r) => s + r.precipitation_sum_mm, 0);
  const rainyDays = rows.filter((r) => r.precipitation_sum_mm >= 1).length;
  const hottest = rows.reduce((a, b) => (b.temperature_max_c > a.temperature_max_c ? b : a));
  const coldest = rows.reduce((a, b) => (b.temperature_min_c < a.temperature_min_c ? b : a));
  return (
    <Board
      caption={`Météo à Lyon sur ${rows.length} jours`}
      showTime={false}
      rows={[
        {
          key: "moyenne",
          label: "Température moyenne",
          value: `${fmtNumber(avg, 1)}°`,
          detail: `sur les ${rows.length} derniers jours`,
        },
        {
          key: "chaud",
          label: "Record de chaleur",
          value: `${fmtNumber(hottest.temperature_max_c, 1)}°`,
          detail: `le ${fmtDate(hottest.day)}`,
        },
        {
          key: "froid",
          label: "Record de froid",
          value: `${fmtNumber(coldest.temperature_min_c, 1)}°`,
          detail: `le ${fmtDate(coldest.day)}`,
        },
        {
          key: "pluie",
          label: "Cumul de pluie",
          value: fmtNumber(rain, 0),
          unit: "mm",
          detail: `${fmtNumber(rainyDays)} jours de pluie (≥ 1 mm) sur ${rows.length}`,
        },
      ]}
    />
  );
}
