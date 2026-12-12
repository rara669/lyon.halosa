import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { LineChart } from "@/components/charts/LineChart";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { RangeFilter, readDays, type SearchParams } from "@/components/RangeFilter";
import { Board } from "@/components/board/Board";
import { AirTowerPanel } from "@/components/air/AirTower";
import { dailyAirColours } from "@/lib/airBands";
import { fmtDateTime, fmtNumber, fmtPercent } from "@/lib/format";
import { getAirQualityHourly } from "@/lib/queries";

export const metadata: Metadata = { title: "Historique qualité de l'air" };

const OPTIONS = [7, 30, 90];

export default function AirHistoryPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader
        title="La qualité de l'air à Lyon, heure par heure"
        board={
          <Suspense fallback={null}>
            <AirBoard searchParams={searchParams} />
          </Suspense>
        }
      >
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

  const airDays = dailyAirColours(rows);

  return (
    <>
      {filter}
      {airDays.length > 0 && (
        <Card
          title="La tour de l'air"
          subtitle="Clin d'œil à la tour Oxygène de la Part-Dieu : chaque jour, le sommet prend la couleur de la qualité de l'air. Rejouez la période jour par jour."
        >
          <AirTowerPanel days={airDays} />
        </Card>
      )}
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

/** Tableau du bandeau : la période choisie, résumée en relevés. */
async function AirBoard({ searchParams }: { searchParams: SearchParams }) {
  const days = await readDays(searchParams, OPTIONS, 7);
  const rows = await getAirQualityHourly(days);
  if (!rows || rows.length === 0) return null;
  const avgAqi = rows.reduce((s, r) => s + r.european_aqi, 0) / rows.length;
  const degraded = rows.filter((r) => r.european_aqi > 40).length;
  const worst = rows.reduce((a, b) => (b.european_aqi > a.european_aqi ? b : a));
  const last = rows.reduce((a, b) => (+new Date(b.observed_at) > +new Date(a.observed_at) ? b : a));
  return (
    <Board
      caption={`Qualité de l'air sur ${days} jours`}
      showTime={false}
      rows={[
        {
          key: "dernier",
          label: "Dernier relevé",
          value: fmtNumber(last.european_aqi),
          unit: "indice",
          detail: `air ${last.aqi_label} · ${fmtDateTime(last.observed_at)}`,
          state: last.european_aqi > 40 ? { tone: "late", label: "Dégradé" } : { tone: "ok", label: "Correct" },
          href: "/",
        },
        {
          key: "moyenne",
          label: "Indice moyen",
          value: fmtNumber(avgAqi),
          detail: "0–20 bon · 20–40 moyen · au-delà dégradé",
          state: avgAqi > 40 ? { tone: "late", label: "Dégradé" } : { tone: "ok", label: "Correct" },
        },
        {
          key: "degrade",
          label: "Heures « dégradé » ou pire",
          value: fmtPercent(degraded / rows.length),
          detail: `${fmtNumber(degraded)} h sur ${fmtNumber(rows.length)}`,
          state: degraded / rows.length > 0.25 ? { tone: "late", label: "Fréquent" } : { tone: "ok", label: "Rare" },
        },
        {
          key: "pic",
          label: "Pic de pollution",
          value: fmtNumber(worst.european_aqi),
          unit: "indice",
          detail: `air ${worst.aqi_label} · ${fmtDateTime(worst.observed_at)}`,
          state: worst.european_aqi > 40 ? { tone: "late", label: "Dégradé" } : { tone: "ok", label: "Correct" },
        },
      ]}
    />
  );
}
