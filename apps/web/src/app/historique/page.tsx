import type { Metadata } from "next";
import Link from "next/link";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import styles from "./historique.module.css";

export const metadata: Metadata = { title: "Historique" };

const CATEGORIES = [
  {
    href: "/historique/meteo",
    title: "Météo",
    text: "Températures et précipitations quotidiennes depuis un an (Open-Meteo + réanalyse ERA5).",
    tables: "fct_weather_hourly · mart_weather_daily",
  },
  {
    href: "/historique/air",
    title: "Qualité de l'air",
    text: "Indice européen, particules fines, NO₂ et ozone heure par heure (Copernicus CAMS).",
    tables: "fct_air_quality_hourly",
  },
  {
    href: "/historique/velov",
    title: "Vélo'v",
    text: "Vélos en station heure par heure et stations le plus souvent vides.",
    tables: "fct_velov_network_hourly · fct_velov_station_hourly",
  },
  {
    href: "/historique/tcl",
    title: "TCL",
    text: "Perturbations du réseau heure par heure : alertes actives et lignes touchées.",
    tables: "fct_tcl_disruptions_hourly",
  },
  {
    href: "/historique/evenements",
    title: "Événements",
    text: "Nombre d'événements par jour, dont la vie nocturne (OpenAgenda).",
    tables: "fct_event_occurrences · mart_events_daily",
  },
];

export default function HistoriquePage() {
  return (
    <>
      <PageHeader eyebrow="Historique" title="Ce que les données racontent dans le temps">
        <p>
          Chaque relevé live est conservé et agrégé par dbt dans des tables de faits
          incrémentales : l&apos;historique continue de s&apos;allonger même après la purge des
          données brutes.
        </p>
      </PageHeader>
      <PageBody>
        <Grid min={260}>
          {CATEGORIES.map((c) => (
            <Link key={c.href} href={c.href} className={styles.tile}>
              <h2>{c.title}</h2>
              <p>{c.text}</p>
              <p className={styles.tables}>{c.tables}</p>
            </Link>
          ))}
        </Grid>
      </PageBody>
    </>
  );
}
