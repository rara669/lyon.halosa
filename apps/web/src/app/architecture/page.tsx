import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Board, type BoardRow } from "@/components/board/Board";
import { Card } from "@/components/Card";
import { PageBody, PageHeader } from "@/components/PageHeader";
import { fmtBytes, fmtCompact, fmtDate, fmtDateTime, fmtPercent } from "@/lib/format";
import { listEndpoints } from "@/lib/openapi";
import { getPlatformStats } from "@/lib/queries";
import { SITE_URL } from "@/lib/site";
import styles from "./architecture.module.css";

export const metadata: Metadata = {
  title: "Architecture",
  description:
    "Comment fonctionne Lyon Data\u00a0: ingestion Dagster, médaillon PostgreSQL, dbt testé, sauvegardes vérifiées et API publique.",
};

const STAGES = [
  {
    name: "Sources",
    tool: "Open data",
    items: [
      "data.grandlyon.com",
      "bus-tracker.fr (GTFS-RT)",
      "Open-Meteo · CAMS",
      "OpenStreetMap · OpenAgenda",
      "RTE éCO2mix · prix des carburants",
      "Brent (EIA via FRED) · BCE",
    ],
  },
  {
    name: "Ingestion",
    tool: "Dagster",
    items: ["assets Python", "schedules 2 min → 1 jour", "retries + backoff", "partitions journalières"],
  },
  {
    name: "Stockage",
    tool: "PostgreSQL 17 + PostGIS",
    items: ["raw · bronze (JSONB brut)", "staging · silver (vues)", "marts · gold (tables)", "ops · métadonnées"],
  },
  {
    name: "Transformation",
    tool: "dbt",
    items: ["incrémental + delete/insert", "tests de qualité", "contrats sur les modèles exposés", "documentation + lignage"],
  },
  {
    name: "Exposition",
    tool: "Next.js",
    items: ["pages live et historiques", "analyses", "API publique", "rôle en lecture seule"],
  },
];

const GUARANTEES = [
  {
    title: "Fraîcheur surveillée",
    text: "Chaque source déclare son délai maximal dans dbt (freshness). Dagster en tire un asset check par table, évalué toutes les 10 minutes, indépendamment des collectes.",
  },
  {
    title: "Alertes sans bruit",
    text: "Un job ou un check qui casse envoie une notification (ntfy / Discord) une seule fois, puis une autre quand il se rétablit, pas une toutes les 2 minutes.",
  },
  {
    title: "Contrats de données",
    text: "Les modèles lus par la page d'accueil et l'API ont des colonnes et types figés\u00a0: un changement incompatible fait échouer dbt en CI, pas le site en production.",
  },
  {
    title: "Sauvegardes prouvées",
    text: "pg_dump chaque nuit, rotation 7 jours + 4 dimanches, copie hors site S3. Un check restaure les tables de faits dans une base jetable et compare les volumes.",
  },
  {
    title: "Contrat entre sources",
    text: "Un test vérifie à chaque run que les retards du flux GTFS-RT correspondent bien à l'horaire théorique GTFS (accord ≥ 95 % à la minute).",
  },
  {
    title: "Intégration et déploiement continus",
    text: "Chaque push\u00a0: lint, tests Python, dbt build sur une base éphémère, build du site et tests de bout en bout (Playwright). Sur master\u00a0: déploiement sur le VPS et smoke test.",
  },
];

export default function ArchitecturePage() {
  return (
    <>
      <PageHeader
        title="Architecture de la plateforme"
        board={
          <Suspense fallback={null}>
            <PlatformBoard />
          </Suspense>
        }
      >
        <p>
          Une plateforme de données complète, auto-hébergée sur un seul VPS (Docker Compose,
          ~1,1&nbsp;Go de RAM au repos, sur un VPS de 2&nbsp;Go)&nbsp;: de l&apos;appel d&apos;API à la page web, chaque étape est
          versionnée, testée et observable.
        </p>
      </PageHeader>
      <PageBody>
        <Card title="Le flux de données" subtitle="De gauche à droite, de l'API à la page">
          <ol className={styles.flow}>
            {STAGES.map((s) => (
              <li key={s.name} className={styles.stage}>
                <h3 className={styles.stageTool}>
                  <span className={styles.stageName}>{s.name}</span> {s.tool}
                </h3>
                <ul>
                  {s.items.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className={styles.links}>
            <a href="/dbt-docs">Documentation dbt complète (lignage, colonnes, tests)</a> ·{" "}
            <Link href="/catalogue">Catalogue des jeux de données</Link> ·{" "}
            <Link href="/sante">Santé des pipelines</Link>
          </p>
        </Card>

        <section aria-labelledby="fiabilite" className={styles.section}>
          <h2 id="fiabilite" className={styles.h2}>
            Ce qui se passe quand ça casse
          </h2>
          <dl className={styles.guarantees}>
            {GUARANTEES.map((g) => (
              <div key={g.title}>
                <dt>{g.title}</dt>
                <dd>{g.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="api-titre" id="api" className={styles.section}>
          <h2 id="api-titre" className={styles.h2}>
            API publique
          </h2>
          <div>
            <p className={styles.prose}>
              Données ouvertes, sans clé. Spécification OpenAPI 3.1&nbsp;:{" "}
              <a href="/api/openapi.json">/api/openapi.json</a>
            </p>
            <ul className={styles.endpoints}>
              {listEndpoints().map((e) => (
                <li key={e.path}>
                  <p>
                    <span className={styles.method}>GET</span>{" "}
                    <a href={e.path} className="mono">
                      {e.path}
                    </a>{" "}
                    — {e.summary}
                  </p>
                  <p className={styles.prose}>{e.description}</p>
                  {e.params.length > 0 && (
                    <p className={styles.params}>
                      {e.params.map((p) => (
                        <span key={p.name}>
                          <code>?{p.name}=</code> {p.description}
                        </span>
                      ))}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <pre className={styles.code}>
              <code>curl -s {SITE_URL}/api/velov/forecast?station=8011</code>
            </pre>
          </div>
        </section>
      </PageBody>
    </>
  );
}

/** Tableau du bandeau : la plateforme en chiffres, lus dans le schéma ops. */
async function PlatformBoard() {
  const stats = await getPlatformStats();
  if (!stats) return null;
  const allGreen = stats.tests_total > 0 && stats.tests_passed === stats.tests_total;
  const runShare = stats.runs_7d ? stats.runs_success_7d / stats.runs_7d : null;
  const rows: BoardRow[] = [
    {
      key: "reponses",
      label: "Réponses d'API stockées",
      value: fmtCompact(stats.raw_rows),
      detail: `JSON brut dans ${stats.n_sources} tables · ${fmtBytes(stats.raw_bytes)} au total`,
      state: { tone: "ok", label: "Collecte" },
    },
    {
      key: "historique",
      label: "Historique depuis",
      value: stats.first_ingested_at ? fmtDate(stats.first_ingested_at) : "––",
      detail: `${stats.n_datasets} tables et vues dans la base`,
      state: { tone: "ok", label: "Conservé" },
      href: "/catalogue",
    },
    {
      key: "runs",
      label: "Runs Dagster réussis, 7 j",
      value: runShare === null ? "––" : fmtPercent(runShare, 1),
      detail: `${fmtCompact(stats.runs_7d)} runs planifiés`,
      state:
        runShare !== null && runShare >= 0.95
          ? { tone: "ok", label: "Tous verts" }
          : { tone: "late", label: "Échecs" },
      href: "/sante",
    },
    {
      key: "tests",
      label: "Tests dbt au vert",
      value: stats.tests_total ? `${stats.tests_passed}/${stats.tests_total}` : "––",
      detail: stats.last_dbt_run
        ? `au dernier run complet de dbt, ${fmtDateTime(stats.last_dbt_run)}`
        : "au dernier run complet de dbt",
      state: allGreen ? { tone: "ok", label: "Tests OK" } : { tone: "late", label: "Tests KO" },
      href: "/sante",
    },
  ];
  return <Board rows={rows} caption="La plateforme en chiffres" showTime={false} />;
}
