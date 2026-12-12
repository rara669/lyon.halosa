"use client";

import { usePathname } from "next/navigation";

/** Page en anglais (/en) : le pied de page s'y lit en anglais, ailleurs en français. */
export function isEnglishPath(pathname: string | null) {
  return pathname === "/en" || (pathname?.startsWith("/en/") ?? false);
}

const GTFS_URL =
  "https://transport.data.gouv.fr/datasets/horaires-theoriques-du-reseau-transports-en-commun-lyonnais";

/**
 * Texte du pied de page. Composant client pour lire le chemin : le reste du
 * pied de page (silhouette de Lyon) reste rendu côté serveur.
 */
export function SiteFooterText({ sourcesClassName }: { sourcesClassName: string }) {
  const english = isEnglishPath(usePathname());

  if (english) {
    return (
      <>
        <p lang="en">
          <strong>Lyon Data</strong> — a data-engineering project: Python ingestion orchestrated
          by Dagster, dbt transformations, PostgreSQL/PostGIS, all self-hosted.
        </p>
        <p className={sourcesClassName} lang="en">
          Sources: <a href="https://data.grandlyon.com">data.grandlyon.com</a> (TCL public
          transport, Vélo&apos;v bike share, districts) · <a href={GTFS_URL}>TCL GTFS timetables
          (SYTRAL Mobilités)</a> (ODbL) · TCL real time <a href="https://bus-tracker.fr">bus-tracker.fr</a>{" "}
          · <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0) ·{" "}
          <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> (ODbL) ·{" "}
          <a href="https://openagenda.com">OpenAgenda</a> · <EnergySources english />
        </p>
      </>
    );
  }

  return (
    <>
      <p>
        <strong>Lyon Data</strong> — projet de data engineering&nbsp;: ingestion Python orchestrée
        par Dagster, transformations dbt, PostgreSQL/PostGIS, le tout auto-hébergé.
      </p>
      <p className={sourcesClassName}>
        Sources&nbsp;: <a href="https://data.grandlyon.com">data.grandlyon.com</a> (TCL, Vélo&apos;v,
        découpage territorial) · horaires <a href={GTFS_URL}>GTFS TCL (SYTRAL Mobilités)</a> (ODbL)
        · temps réel TCL <a href="https://bus-tracker.fr">bus-tracker.fr</a> ·{" "}
        <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0) ·{" "}
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> (ODbL) ·{" "}
        <a href="https://openagenda.com">OpenAgenda</a> · <EnergySources english={false} />
      </p>
    </>
  );
}

/** Module Énergie : RTE éCO2mix et prix des carburants (Licence Ouverte), Brent, BCE. */
function EnergySources({ english }: { english: boolean }) {
  return (
    <>
      <a href="https://odre.opendatasoft.com">RTE éCO2mix (ODRE)</a> {english ? "and" : "et"}{" "}
      <a href="https://data.economie.gouv.fr/explore/dataset/prix-des-carburants-en-france-flux-instantane-v2/">
        {english ? "French fuel prices" : "prix des carburants"}
      </a>{" "}
      (Licence Ouverte) · Brent <a href="https://fred.stlouisfed.org/series/DCOILBRENTEU">EIA via FRED</a> ·{" "}
      <a href="https://data.ecb.europa.eu">{english ? "ECB exchange rates" : "taux de change BCE"}</a>
    </>
  );
}
