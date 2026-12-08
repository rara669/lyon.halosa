import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { LineChart } from "@/components/charts/LineChart";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { RangeFilter, readDays, type SearchParams } from "@/components/RangeFilter";
import { StatRow, StatTile } from "@/components/StatTile";
import { fmtDateTime, fmtNumber, fmtPercent } from "@/lib/format";
import { getAirQualityHourly } from "@/lib/queries";

export const metadata: Metadata = { title: "Historique qualité de l'air" };

const OPTIONS = [7, 30, 90];

export default function AirHistoryPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader eyebrow="Historique · Air" title="La qualité de l'air à Lyon, heure par heure">
        <p>
          Indice européen (EAQI) et concentrations de particules fines, dioxyde d&apos;azote et
          ozone. Valeurs <strong>modélisées</strong> par le service européen Copernicus (CAMS,
          maille ~10 km) et diffusées par Open-Meteo : idéales pour les tendances, pas pour une
          mesure rue par rue.
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Chargement…" />}>
          <AirHistory searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function AirHistory({ searchParams }: { searchParams: SearchParams }) {
  const days = await readDays(searchParams, OPTIONS, 7);
  const rows = await getAirQualityHourly(days);
  if (!rows) return <Unavailable />;

  const filter = <RangeFilter basePath="/historique/air" options={OPTIONS} current={days} />;
  if (rows.length === 0) {
    return (
      <>
        {filter}
        <EmptyState>Pas encore d&apos;historique : la qualité de l&apos;air est relevée chaque heure.</EmptyState>
      </>
    );
  }

  const avgAqi = rows.reduce((s, r) => s + r.european_aqi, 0) / rows.length;
  const degraded = rows.filter((r) => r.european_aqi > 40).length;
  const worst = rows.reduce((a, b) => (b.european_aqi > a.european_aqi ? b : a));

  return (
    <>
      {filter}
      <Card title="En résumé">
        <StatRow>
          <StatTile label="Indice moyen" value={fmtNumber(avgAqi)} detail="0–20 bon · > 40 dégradé" />
          <StatTile
            label="Heures « dégradé » ou pire"
            value={fmtPercent(degraded / rows.length)}
            detail={`${fmtNumber(degraded)} h sur ${fmtNumber(rows.length)}`}
          />
          <StatTile
            label="Pic"
            value={`${fmtNumber(worst.european_aqi)} (${worst.aqi_label})`}
            detail={fmtDateTime(worst.observed_at)}
          />
        </StatRow>
      </Card>
      <Grid min={420}>
        <Card title="Indice européen de qualité de l'air" subtitle="Plus il est haut, plus l'air est pollué">
          <LineChart
            caption="Indice européen de qualité de l'air, heure par heure"
            data={rows}
            x="observed_at"
            series={[{ key: "european_aqi", label: "Indice", color: "var(--series-1)" }]}
            xFormat="day"
            tooltipXFormat="datetime"
            yFormat="int"
            area
          />
        </Card>
        <Card title="Polluants" subtitle="Concentrations horaires (µg/m³)">
          <LineChart
            caption="Concentrations horaires de PM2.5, PM10 et NO₂"
            data={rows}
            x="observed_at"
            series={[
              { key: "pm2_5_ugm3", label: "PM2.5", color: "var(--series-1)" },
              { key: "pm10_ugm3", label: "PM10", color: "var(--series-2)" },
              { key: "no2_ugm3", label: "NO₂", color: "var(--series-3)" },
            ]}
            xFormat="day"
            tooltipXFormat="datetime"
            yFormat="dec1"
          />
        </Card>
      </Grid>
    </>
  );
}
