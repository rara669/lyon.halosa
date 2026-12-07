import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { fmtDay } from "@/lib/format";
import { getEventsDaily } from "@/lib/queries";

export const metadata: Metadata = { title: "Historique des événements" };

export default function EventsHistoryPage() {
  return (
    <>
      <PageHeader eyebrow="Historique · Événements" title="L'agenda lyonnais en chiffres">
        <p>
          Événements publics OpenAgenda des 30 derniers jours et des 60 prochains. Une
          représentation est classée « vie nocturne » si elle commence après 21 h ou si son titre
          et ses mots-clés l&apos;indiquent (soirée, club, DJ, concert…).
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Chargement…" />}>
          <EventsHistory />
        </Suspense>
      </PageBody>
    </>
  );
}

async function EventsHistory() {
  const rows = await getEventsDaily(30, 60);
  if (!rows) return <Unavailable />;
  if (rows.length === 0) {
    return (
      <EmptyState>
        Aucun événement pour l&apos;instant : renseigner <code>OPENAGENDA_KEY</code> et{" "}
        <code>OPENAGENDA_AGENDA_UIDS</code> pour activer la collecte quotidienne.
      </EmptyState>
    );
  }
  return (
    <Grid min={420}>
      <Card title="Événements par jour">
        <ColumnChart
          caption="Nombre d'événements par jour"
          data={rows.map((r) => ({ label: fmtDay(r.day), value: r.n_events }))}
          valueLabel="Événements"
          valueFormat="int"
        />
      </Card>
      <Card title="Dont vie nocturne">
        <ColumnChart
          caption="Nombre d'événements de vie nocturne par jour"
          data={rows.map((r) => ({ label: fmtDay(r.day), value: r.n_nightlife_events }))}
          valueLabel="Vie nocturne"
          valueFormat="int"
          color="var(--series-2)"
        />
      </Card>
    </Grid>
  );
}
