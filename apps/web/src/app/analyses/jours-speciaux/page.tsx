import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { LineChart } from "@/components/charts/LineChart";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { StatRow, StatTile } from "@/components/StatTile";
import { fmtDay, fmtNumber, fmtSigned } from "@/lib/format";
import { getSpecialDays, type SpecialDayHour } from "@/lib/queries";
import styles from "../analyses.module.css";

export const metadata: Metadata = { title: "Fête des Lumières et jours fériés" };

export default function SpecialDaysPage() {
  return (
    <>
      <PageHeader eyebrow="Analyses · Jours particuliers" title="Quand la ville sort de ses habitudes">
        <p>
          Chaque jour particulier (Fête des Lumières, jour férié) est comparé heure par heure au{" "}
          <strong>même jour de la semaine</strong> sur les jours ordinaires des quatre semaines
          avant et après : comparer un samedi de fête à un mardi n&apos;aurait aucun sens. La
          référence se renforce à mesure que l&apos;historique s&apos;allonge.
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Chargement…" />}>
          <SpecialDays />
        </Suspense>
      </PageBody>
    </>
  );
}

async function SpecialDays() {
  const rows = await getSpecialDays();
  if (!rows) return <Unavailable />;
  if (rows.length === 0) {
    return (
      <EmptyState>
        Aucun jour particulier dans la période collectée pour l&apos;instant (référentiel :{" "}
        <code>seeds/special_days.csv</code>).
      </EmptyState>
    );
  }
  const byDay = new Map<string, SpecialDayHour[]>();
  for (const r of rows) {
    const key = new Date(r.day).toISOString().slice(0, 10);
    byDay.set(key, [...(byDay.get(key) ?? []), r]);
  }
  return (
    <>
      {[...byDay.entries()].map(([key, hours]) => (
        <DayCard key={key} hours={hours} />
      ))}
    </>
  );
}

function avg(values: (number | null)[]) {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}

function DayCard({ hours }: { hours: SpecialDayHour[] }) {
  const first = hours[0];
  const baselineDays = Math.max(...hours.map((h) => h.baseline_days));
  // soirée = 18 h → minuit, quand la Fête des Lumières bat son plein
  const evening = hours.filter((h) => h.hour_of_day >= 18);
  const share = avg(evening.map((h) => h.velov_docked_share));
  const shareRef = avg(evening.map((h) => h.velov_baseline_docked_share));
  const delay = avg(evening.map((h) => h.tcl_avg_delay_s));
  const delayRef = avg(evening.map((h) => h.tcl_baseline_delay_s));
  const data = hours.map((h) => ({
    hour_of_day: h.hour_of_day,
    velov: h.velov_docked_share,
    velov_ref: h.velov_baseline_docked_share,
    delay: h.tcl_avg_delay_s === null ? null : h.tcl_avg_delay_s / 60,
    delay_ref: h.tcl_baseline_delay_s === null ? null : h.tcl_baseline_delay_s / 60,
  }));
  const hasRef = baselineDays > 0;
  const hasVelov = data.some((d) => d.velov !== null);
  const hasTcl = data.some((d) => d.delay !== null);

  return (
    <section className={styles.section} aria-label={`${first.label}, ${fmtDay(first.day)}`}>
      <h2 className={styles.h2}>
        {first.label} · {fmtDay(first.day)}
      </h2>
      <Card
        title="La soirée (18 h – minuit)"
        subtitle={
          hasRef
            ? `Référence : ${baselineDays} jour(s) ordinaire(s) du même type`
            : "Pas encore de jour de référence comparable : la comparaison apparaîtra d'elle-même."
        }
      >
        <StatRow>
          <StatTile
            label="Vélos restés en station"
            value={share === null ? "–" : `${fmtNumber(share * 100, 1)} %`}
            detail={
              share !== null && shareRef !== null
                ? `${fmtSigned((share - shareRef) * 100, 1, " pt")} vs d'habitude`
                : undefined
            }
          />
          <StatTile
            label="Retard TCL moyen"
            value={delay === null ? "–" : `${fmtNumber(delay / 60, 1)} min`}
            detail={
              delay !== null && delayRef !== null
                ? `${fmtSigned((delay - delayRef) / 60, 1, " min")} vs d'habitude`
                : undefined
            }
          />
        </StatRow>
      </Card>
      <Grid min={400}>
        <Card title="Vélo'v" subtitle="Part de vélos garés (plus bas = plus de vélos en circulation)">
          {hasVelov ? (
            <LineChart
              caption={`Part de vélos en station heure par heure, ${first.label}`}
              data={data}
              x="hour_of_day"
              series={[
                { key: "velov", label: "Ce jour-là", color: "var(--series-1)" },
                ...(hasRef ? [{ key: "velov_ref", label: "D'habitude", color: "var(--series-2)" }] : []),
              ]}
              xFormat="hourOfDay"
              yFormat="percent"
            />
          ) : (
            <EmptyState>
              Pas encore d&apos;heure complète de relevés Vélo&apos;v ce jour-là.
            </EmptyState>
          )}
        </Card>
        <Card title="TCL" subtitle="Retard moyen des courses (minutes)">
          {hasTcl ? (
            <LineChart
              caption={`Retard moyen TCL heure par heure, ${first.label}`}
              data={data}
              x="hour_of_day"
              series={[
                { key: "delay", label: "Ce jour-là", color: "var(--series-1)" },
                ...(hasRef ? [{ key: "delay_ref", label: "D'habitude", color: "var(--series-2)" }] : []),
              ]}
              xFormat="hourOfDay"
              yFormat="minutes"
            />
          ) : (
            <EmptyState>Pas encore de course TCL suivie ce jour-là.</EmptyState>
          )}
        </Card>
      </Grid>
    </section>
  );
}
