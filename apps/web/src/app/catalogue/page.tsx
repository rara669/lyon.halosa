import type { Metadata } from "next";
import { Suspense } from "react";
import { Ago } from "@/components/Ago";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { PageBody, PageHeader } from "@/components/PageHeader";
import { StatRow, StatTile } from "@/components/StatTile";
import { fmtBytes, fmtNumber } from "@/lib/format";
import { getCatalog, type CatalogEntry } from "@/lib/queries";
import styles from "./catalogue.module.css";

export const metadata: Metadata = { title: "Catalogue de données" };

const LAYERS: { key: CatalogEntry["layer"]; title: string; text: string }[] = [
  {
    key: "bronze",
    title: "Bronze — données brutes (raw)",
    text: "Une ligne par réponse d'API, JSON intact. Jamais modifié : on peut tout recalculer sans rappeler les sources. Rétention limitée pour les flux à haute fréquence.",
  },
  {
    key: "silver",
    title: "Silver — données nettoyées (staging)",
    text: "Vues dbt qui extraient, typent et renomment les champs du JSON. Aucune logique métier.",
  },
  {
    key: "gold",
    title: "Gold — données exposées (marts)",
    text: "Ce que lit le site : vues live sur le dernier relevé, référentiels, faits historisés incrémentaux et analyses.",
  },
  {
    key: "ops",
    title: "Ops — métadonnées de la plateforme",
    text: "Catalogue, historique des runs Dagster et résultats des tests dbt.",
  },
];

const CATEGORY_LABELS: Record<string, string> = {
  meteo: "Météo",
  velov: "Vélo'v",
  tcl: "TCL",
  geo: "Territoire",
  vie_nocturne: "Vie nocturne",
  live: "Live",
  referentiels: "Référentiel",
  historique: "Historique",
  analyses: "Analyse",
  plateforme: "Plateforme",
};

export default function CataloguePage() {
  return (
    <>
      <PageHeader eyebrow="Catalogue" title="Où sont stockées les données">
        <p>
          Chaque table et vue de la base, rangée par couche de l&apos;architecture médaillon.
          Volumétrie, fraîcheur et documentation sont mises à jour toutes les heures à partir de
          PostgreSQL et du manifest dbt.
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Chargement du catalogue…" />}>
          <Catalog />
        </Suspense>
      </PageBody>
    </>
  );
}

async function Catalog() {
  const entries = await getCatalog();
  if (!entries) return <Unavailable />;
  if (entries.length === 0) {
    return <EmptyState>Le catalogue est généré au premier run du job horaire dbt.</EmptyState>;
  }

  const totalSize = entries.reduce((s, e) => s + (e.size_bytes ?? 0), 0);
  const sources = entries.filter((e) => e.layer === "bronze").length;
  const refreshed = entries[0].refreshed_at;

  return (
    <>
      <Card title="Vue d'ensemble" aside={<Ago date={refreshed} prefix="Mis à jour " />}>
        <StatRow>
          <StatTile label="Jeux de données" value={fmtNumber(entries.length)} />
          <StatTile label="Sources brutes" value={fmtNumber(sources)} />
          <StatTile label="Volume total" value={fmtBytes(totalSize)} />
          <StatTile
            label="Tables exposées au site"
            value={fmtNumber(entries.filter((e) => e.layer === "gold").length)}
          />
        </StatRow>
      </Card>
      {LAYERS.map((layer) => {
        const list = entries.filter((e) => e.layer === layer.key);
        if (list.length === 0) return null;
        return (
          <Card key={layer.key} title={layer.title} subtitle={layer.text}>
            <ul className={styles.list}>
              {list.map((e) => (
                <li key={`${e.schema_name}.${e.table_name}`}>
                  <details className={styles.item}>
                    <summary>
                      <span className={styles.name}>
                        <span className={styles.schema}>{e.schema_name}.</span>
                        {e.table_name}
                      </span>
                      <span className={styles.badge}>
                        {CATEGORY_LABELS[e.category] ?? e.category}
                      </span>
                      <span className={styles.meta}>
                        {e.object_type === "vue" ? "vue" : `${fmtNumber(e.row_count)} lignes`}
                        {e.object_type === "table" && ` · ${fmtBytes(e.size_bytes)}`}
                      </span>
                      <span className={styles.meta}>
                        {e.last_loaded_at && <Ago date={e.last_loaded_at} prefix="Chargé " />}
                      </span>
                    </summary>
                    <div className={styles.body}>
                      {e.description && <p className={styles.description}>{e.description}</p>}
                      <table className={styles.columns}>
                        <thead>
                          <tr>
                            <th scope="col">Colonne</th>
                            <th scope="col">Type</th>
                            <th scope="col">Description</th>
                          </tr>
                        </thead>
                        <tbody>
                          {e.columns.map((c) => (
                            <tr key={c.name}>
                              <td className="mono">{c.name}</td>
                              <td className={styles.type}>{c.type}</td>
                              <td>{c.description ?? ""}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </>
  );
}
