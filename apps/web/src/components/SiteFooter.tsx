import { Skyline } from "./Skyline";
import styles from "./SiteFooter.module.css";

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <Skyline className={styles.skyline} />
      <div className={styles.inner}>
        <p>
          <strong>Lyon Data</strong> — projet de data engineering : ingestion Python orchestrée
          par Dagster, transformations dbt, PostgreSQL/PostGIS, le tout auto-hébergé.
        </p>
        <p className={styles.sources}>
          Sources : <a href="https://data.grandlyon.com">data.grandlyon.com</a> (TCL, Vélo&apos;v,
          découpage territorial) · horaires{" "}
          <a href="https://transport.data.gouv.fr/datasets/horaires-theoriques-du-reseau-transports-en-commun-lyonnais">
            GTFS TCL (SYTRAL Mobilités)
          </a>{" "}
          (ODbL) · temps réel TCL <a href="https://bus-tracker.fr">bus-tracker.fr</a> · {" "}
          <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0) ·{" "}
          <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> (ODbL) ·{" "}
          <a href="https://openagenda.com">OpenAgenda</a>
        </p>
      </div>
    </footer>
  );
}
