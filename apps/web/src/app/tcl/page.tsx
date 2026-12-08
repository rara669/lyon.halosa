import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AlertGroups } from "@/components/AlertGroups";
import { Board, type BoardRow } from "@/components/board/Board";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { BarChart } from "@/components/charts/BarChart";
import { LineChart } from "@/components/charts/LineChart";
import { LineBadge } from "@/components/LineBadge";
import { Grid, PageBody, PageHeader, Section } from "@/components/PageHeader";
import type { SearchParams } from "@/components/RangeFilter";
import { fmtNumber, fmtPercent } from "@/lib/format";
import {
  getAlertsByLine,
  getCurrentAlerts,
  getGtfsFeed,
  getGtfsStatus,
  getLineSchedule,
  getNightLines,
  getPunctuality,
  getTclLines,
  getTclNetworkStatus,
  getTclNetworkSummary,
  type LineFrequency,
  type LinePunctuality,
} from "@/lib/queries";
import styles from "./tcl.module.css";

export const metadata: Metadata = { title: "Réseau TCL" };

const DAY_TYPES = [
  { key: "semaine", label: "En semaine" },
  { key: "vendredi", label: "Vendredi" },
  { key: "samedi", label: "Samedi" },
  { key: "dimanche", label: "Dimanche" },
] as const;

const SOURCE_LABEL = {
  grandlyon: "source officielle data.grandlyon.com",
  bus_tracker: "flux GTFS-RT bus-tracker.fr (dérivé des données SIRI de SYTRAL Mobilités)",
} as const;

export default function TclPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader
        title="Le réseau TCL à la loupe"
        board={
          <Suspense fallback={<p className={styles.boardWait}>Chargement du tableau…</p>}>
            <TclBoard />
          </Suspense>
        }
      >
        <p>
          Métro, tram, funiculaire et ~800 lignes de bus : l&apos;état du trafic, l&apos;offre
          théorique (horaires GTFS) et la ponctualité mesurée en temps réel.
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Le réseau" />}>
          <NetworkSection />
        </Suspense>

        <Section id="trafic" title="Trafic" lede="Perturbations en cours et lignes les plus souvent touchées.">
          <Suspense fallback={<CardSkeleton title="Trafic" />}>
            <TrafficSection />
          </Suspense>
        </Section>

        <Section
          id="horaires"
          title="Horaires et offre"
          lede="Offre théorique calculée depuis le GTFS, selon les vraies règles de calendrier."
        >
          <Suspense fallback={<CardSkeleton title="Horaires" />}>
            <ScheduleSection searchParams={searchParams} />
          </Suspense>
        </Section>

        <Section
          id="ponctualite"
          title="Ponctualité"
          lede="Retard de chaque course suivie en temps réel, ligne par ligne, sur les 7 derniers jours."
        >
          <Suspense fallback={<CardSkeleton title="Ponctualité" />}>
            <PunctualitySection />
          </Suspense>
        </Section>
      </PageBody>
    </>
  );
}

/** Tableau du bandeau : le réseau en ce moment, relevé par relevé. */
async function TclBoard() {
  const [status, alerts] = await Promise.all([getTclNetworkStatus(), getCurrentAlerts()]);
  if (!status) {
    return (
      <p className={styles.boardWait}>
        Temps réel indisponible pour l&apos;instant : le flux est relu toutes les 2 minutes.
      </p>
    );
  }
  const shortTerm = (alerts ?? []).filter((a) => a.is_short_term);
  const nLines = new Set(shortTerm.map((a) => a.line_code)).size;
  const onTime = status.on_time_share ?? 0;
  const rows: BoardRow[] = [
    {
      key: "vehicules",
      time: status.refreshed_at,
      label: "Véhicules en circulation",
      value: fmtNumber(status.n_vehicles),
      detail: "bus, trams et métros suivis par GTFS-RT",
      state: { tone: "ok", label: "Suivis" },
    },
    {
      key: "heure",
      time: status.refreshed_at,
      label: "Courses à l'heure",
      value: fmtPercent(status.on_time_share),
      detail: "entre 1 min d'avance et 3 min de retard",
      state: onTime >= 0.8 ? { tone: "ok", label: "Ponctuel" } : { tone: "late", label: "Retards" },
    },
    {
      key: "retard",
      time: status.refreshed_at,
      label: "Retard moyen",
      value: fmtNumber(status.avg_delay_min, 1),
      unit: "min",
      detail: `sur ${fmtNumber(status.n_trips)} courses · ${fmtNumber(status.n_trips_over_5min)} à plus de 5 min`,
      state:
        (status.avg_delay_min ?? 0) <= 3 ? { tone: "ok", label: "Normal" } : { tone: "late", label: "Élevé" },
    },
    {
      key: "perturbations",
      time: status.refreshed_at,
      label: "Perturbations en cours",
      value: fmtNumber(shortTerm.length),
      detail: shortTerm.length ? `${nLines} lignes concernées` : "aucune alerte ponctuelle",
      state:
        shortTerm.length === 0 ? { tone: "ok", label: "Trafic normal" } : { tone: "late", label: "Perturbé" },
      href: "/tcl#trafic",
    },
  ];
  return <Board rows={rows} caption="Le réseau TCL en ce moment" />;
}

async function NetworkSection() {
  const summary = await getTclNetworkSummary();
  if (!summary) return <Unavailable />;
  const byMode = Object.fromEntries(summary.modes.map((m) => [m.mode_label, m.n_lines]));

  return (
    <Card
      title="Le réseau en chiffres"
      subtitle="Référentiels open data, mis à jour chaque nuit"
      aside={<Link href="/#carte">Voir le réseau en direct sur la carte</Link>}
    >
      <table className={styles.table}>
        <caption className="visually-hidden">Le réseau TCL en chiffres</caption>
        <tbody>
          <tr>
            <th scope="row">Lignes</th>
            <td className={`${styles.num} ${styles.big}`}>
              {fmtNumber(summary.modes.reduce((s, m) => s + m.n_lines, 0))}
            </td>
            <td className={styles.muted}>
              {byMode["Métro"] ?? 0} métro · {byMode["Funiculaire"] ?? 0} funiculaire ·{" "}
              {byMode["Tramway"] ?? 0} tram · {byMode["Bus"] ?? 0} bus
            </td>
          </tr>
          <tr>
            <th scope="row">Arrêts</th>
            <td className={`${styles.num} ${styles.big}`}>{fmtNumber(summary.n_stops)}</td>
            <td className={styles.muted}>dont {fmtNumber(summary.n_rail_stops)} stations métro et tram</td>
          </tr>
          <tr>
            <th scope="row">Accessibles PMR</th>
            <td className={`${styles.num} ${styles.big}`}>
              {fmtPercent(summary.n_stops ? summary.n_accessible_stops / summary.n_stops : null)}
            </td>
            <td className={styles.muted}>{fmtNumber(summary.n_accessible_stops)} arrêts</td>
          </tr>
          <tr>
            <th scope="row">Parcs relais</th>
            <td className={`${styles.num} ${styles.big}`}>{fmtNumber(summary.n_park_rides)}</td>
            <td className={styles.muted}>{fmtNumber(summary.park_ride_capacity)} places de stationnement</td>
          </tr>
        </tbody>
      </table>
    </Card>
  );
}

async function TrafficSection() {
  const [alerts, byLine] = await Promise.all([getCurrentAlerts(), getAlertsByLine(10)]);
  if (!alerts || !byLine) return <Unavailable />;
  if (byLine.length === 0 && alerts.length === 0) {
    return (
      <EmptyState>
        Pas encore de relevé d&apos;alertes : le temps réel est collecté toutes les 2 minutes.
      </EmptyState>
    );
  }
  const shortTerm = alerts.filter((a) => a.is_short_term);
  const longTerm = alerts.filter((a) => !a.is_short_term);
  const source = alerts[0]?.source;
  // Si toutes les lignes du classement sont à égalité (ex. grève : 100 % partout),
  // une barre par ligne n'apprend rien : on le dit et on liste les lignes.
  const shares = byLine.map((l) => l.disrupted_share);
  const flat = shares.length > 1 && Math.max(...shares) - Math.min(...shares) < 0.02;

  return (
    <Grid min={420}>
      <Card
        title="Perturbations en cours"
        subtitle={source ? `Alertes ponctuelles (3 jours au plus) · ${SOURCE_LABEL[source]}` : undefined}
      >
        <AlertGroups
          alerts={shortTerm}
          limit={8}
          badgeLimit={24}
          emptyText="Aucune perturbation ponctuelle en cours."
        />
        {longTerm.length > 0 && (
          <details className={styles.details}>
            <summary>
              {fmtNumber(longTerm.length)} informations de longue durée (travaux, déviations…)
            </summary>
            <AlertGroups alerts={longTerm} limit={20} badgeLimit={24} />
          </details>
        )}
      </Card>
      <Card
        title="Lignes les plus perturbées"
        subtitle="Part du temps avec une perturbation ponctuelle, depuis le début de la collecte (30 j max)"
      >
        {byLine.length === 0 ? (
          <EmptyState>Pas encore assez d&apos;historique.</EmptyState>
        ) : flat ? (
          <>
            <EmptyState label="Ex æquo">
              Ces {byLine.length} lignes sont toutes perturbées {fmtPercent(shares[0])} du temps depuis
              le début de la collecte : le classement se départagera avec plus d&apos;historique.
            </EmptyState>
            <p className={styles.badgeRow}>
              {byLine.map((l) => (
                <LineBadge key={l.line_code} code={l.line_code} color={l.color_hex} />
              ))}
            </p>
          </>
        ) : (
          <BarChart
            caption="Lignes TCL les plus souvent perturbées"
            rows={byLine.map((l) => ({
              label: `${l.mode_label ?? ""} ${l.line_code}`.trim(),
              values: { share: l.disrupted_share },
            }))}
            series={[{ key: "share", label: "Part du temps perturbée", color: "var(--series-1)" }]}
            valueFormat="percent"
          />
        )}
        <p className={styles.more}>
          <Link href="/historique/tcl">Historique des perturbations</Link>
        </p>
      </Card>
    </Grid>
  );
}

async function ScheduleSection({ searchParams }: { searchParams: SearchParams }) {
  const [nLines, lines, night, feed] = await Promise.all([
    getGtfsStatus(),
    getTclLines(),
    getNightLines(),
    getGtfsFeed(),
  ]);
  if (nLines === null || !lines || !night) return <Unavailable />;
  if (nLines === 0) {
    return (
      <EmptyState>
        Les horaires théoriques (GTFS) sont chargés chaque nuit : fréquences, premiers et derniers
        départs et réseau de nuit apparaîtront après le prochain chargement.
      </EmptyState>
    );
  }
  const feedLabel =
    feed?.source === "grandlyon"
      ? "GTFS officiel TCL (data.grandlyon.com)"
      : "GTFS TCL, export public sous licence ODbL (transport.data.gouv.fr)";

  const params = await searchParams;
  const raw = Array.isArray(params.ligne) ? params.ligne[0] : params.ligne;
  const selected =
    lines.find((l) => l.line_code === raw?.toUpperCase()) ?? lines.find((l) => l.line_code === "A") ?? lines[0];
  const schedule = await getLineSchedule(selected.line_code);
  if (!schedule) return <Unavailable />;

  // une ligne par heure de service, une colonne par type de jour
  const hours = new Map<number, Record<string, number>>();
  for (const f of schedule.frequency as LineFrequency[]) {
    const row = hours.get(f.service_hour) ?? { service_hour: f.service_hour };
    row[f.day_type] = f.departures_per_hour;
    hours.set(f.service_hour, row);
  }
  const frequencyRows = [...hours.values()].sort((a, b) => a.service_hour - b.service_hour);
  const nightByLine = new Map<string, (typeof night)[number]>();
  for (const n of night) if (!nightByLine.has(n.line_code)) nightByLine.set(n.line_code, n);

  return (
    <>
      <form className={styles.picker} action="/tcl#horaires">
        <label htmlFor="ligne">Ligne</label>
        <select id="ligne" name="ligne" defaultValue={selected.line_code}>
          {lines.map((l) => (
            <option key={l.line_code} value={l.line_code}>
              {l.mode_label} {l.line_code}
              {l.terminus_a ? ` — ${l.terminus_a} ↔ ${l.terminus_b ?? ""}` : ""}
            </option>
          ))}
        </select>
        <button type="submit">Afficher les horaires</button>
        <span className={styles.source}>Source : {feedLabel}</span>
      </form>

      <Grid min={420}>
        <Card
          title={`Fréquence · ${selected.mode_label} ${selected.line_code}`}
          subtitle="Départs par heure depuis le terminus (moyenne des deux sens)"
        >
          {frequencyRows.length > 0 ? (
            <LineChart
              caption={`Départs par heure de la ligne ${selected.line_code} selon le jour`}
              data={frequencyRows}
              x="service_hour"
              series={[
                { key: "semaine", label: "En semaine", color: "var(--series-1)" },
                { key: "samedi", label: "Samedi", color: "var(--series-2)" },
                { key: "dimanche", label: "Dimanche", color: "var(--series-3)" },
              ]}
              xFormat="serviceHour"
              yFormat="dec1"
              height={240}
            />
          ) : (
            <EmptyState>Pas d&apos;horaires pour cette ligne aux dates de référence.</EmptyState>
          )}
        </Card>
        <Card title="Premiers et derniers départs" subtitle="Depuis le terminus, prochains jours de chaque type">
          {schedule.spans.length > 0 ? (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Jour</th>
                  <th scope="col" className={styles.num}>
                    Premier
                  </th>
                  <th scope="col" className={styles.num}>
                    Dernier
                  </th>
                  <th scope="col" className={styles.num}>
                    Départs
                  </th>
                </tr>
              </thead>
              <tbody>
                {DAY_TYPES.map((d) => {
                  const s = schedule.spans.find((x) => x.day_type === d.key);
                  return (
                    <tr key={d.key}>
                      <th scope="row">{d.label}</th>
                      <td className={`${styles.num} ${styles.big}`}>{s?.first_departure ?? "–"}</td>
                      <td className={`${styles.num} ${styles.big}`}>
                        {s ? s.last_departure : "–"}
                        {s && s.last_departure_s >= 86400 && <span className={styles.night}> nuit</span>}
                      </td>
                      <td className={styles.num}>{s ? fmtNumber(s.n_departures) : "pas de service"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <EmptyState>Pas d&apos;horaires pour cette ligne.</EmptyState>
          )}
        </Card>
      </Grid>

      <Card
        title="Rentrer après une soirée"
        subtitle="Lignes qui circulent après 0 h 30 les nuits du vendredi et du samedi"
      >
        {nightByLine.size === 0 ? (
          <EmptyState>Aucune ligne ne circule après 0 h 30 aux dates de référence.</EmptyState>
        ) : (
          <ul className={styles.nightList}>
            {[...nightByLine.values()]
              .sort((a, b) => b.last_departure.localeCompare(a.last_departure))
              .map((n) => (
                <li key={n.line_code}>
                  <Link href={`/tcl?ligne=${encodeURIComponent(n.line_code)}#horaires`} aria-label={`Horaires de la ligne ${n.line_code}`}>
                    <LineBadge code={n.line_code} color={n.color_hex} />
                  </Link>
                  <span className={styles.nightTime}>{n.last_departure}</span>
                  <span className={styles.muted}>{n.day_type}</span>
                </li>
              ))}
          </ul>
        )}
      </Card>
    </>
  );
}

const PUNCTUALITY_TOP = 15;

async function PunctualitySection() {
  const rows = await getPunctuality();
  if (!rows) return <Unavailable />;
  if (rows.length === 0) {
    return (
      <EmptyState>
        La ponctualité se calcule à partir du temps réel collecté toutes les 2 minutes : les
        premières lignes apparaissent dès que 10 courses ont été suivies (environ une heure).
      </EmptyState>
    );
  }
  const source = rows[0].source;
  // Colonnes de régularité : seulement si la source les fournit (source officielle)
  const hasHeadway = rows.some((r) => r.avg_observed_headway_min != null || r.headway_cv != null);
  const sorted = [...rows].sort((a, b) => (a.on_time_share ?? 1) - (b.on_time_share ?? 1));
  const top = sorted.slice(0, PUNCTUALITY_TOP);
  const rest = sorted.slice(PUNCTUALITY_TOP);
  const total = rows.reduce((s, r) => s + r.n_courses, 0);

  return (
    <Card
      title="Les lignes les moins ponctuelles"
      subtitle={
        source === "grandlyon"
          ? "Grands pôles suivis · prochains passages officiels comparés aux horaires GTFS"
          : `${fmtNumber(rows.length)} lignes, ${fmtNumber(total)} courses suivies · ${SOURCE_LABEL.bus_tracker}`
      }
    >
      <PunctualityTable rows={top} hasHeadway={hasHeadway} />
      {rest.length > 0 && (
        <details className={styles.details}>
          <summary>Voir les {fmtNumber(rest.length)} autres lignes</summary>
          <PunctualityTable rows={rest} hasHeadway={hasHeadway} />
        </details>
      )}
      <dl className={styles.method}>
        <div>
          <dt>À l&apos;heure</dt>
          <dd>entre 1 min d&apos;avance et 3 min de retard.</dd>
        </div>
        <div>
          <dt>Retard moyen</dt>
          <dd>heure estimée − horaire théorique, en fin de suivi de la course.</dd>
        </div>
        <div>
          <dt>Retard pris</dt>
          <dd>évolution du retard pendant le suivi de la course.</dd>
        </div>
        {hasHeadway && (
          <div>
            <dt>Régularité</dt>
            <dd>variabilité des intervalles entre passages (coefficient de variation).</dd>
          </div>
        )}
        <div>
          <dt>Calcul</dt>
          <dd>recalculé chaque heure par dbt.</dd>
        </div>
      </dl>
    </Card>
  );
}

function PunctualityTable({ rows, hasHeadway }: { rows: LinePunctuality[]; hasHeadway: boolean }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Ligne</th>
            <th scope="col" className={styles.barCol}>
              À l&apos;heure
            </th>
            <th scope="col" className={styles.num}>
              Retard moyen
            </th>
            <th scope="col" className={styles.num}>
              Retard pris
            </th>
            <th scope="col" className={styles.num}>
              Courses
            </th>
            {hasHeadway && (
              <>
                <th scope="col" className={styles.num}>
                  Intervalle
                </th>
                <th scope="col">Régularité</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const share = r.on_time_share ?? 0;
            const cv = r.headway_cv;
            return (
              <tr key={r.line_code}>
                <th scope="row">
                  <LineBadge code={r.line_code} color={r.color_hex} />
                </th>
                <td className={styles.barCol}>
                  <span className={styles.share}>
                    <span className={styles.shareN}>{fmtPercent(r.on_time_share)}</span>
                    <span className={styles.track} aria-hidden="true">
                      <span className={styles.fill} style={{ width: `${share * 100}%` }} />
                    </span>
                  </span>
                </td>
                <td className={styles.num}>
                  {r.avg_delay_min == null ? "–" : `${fmtNumber(r.avg_delay_min, 1)} min`}
                </td>
                <td className={styles.num}>
                  {r.avg_drift_min == null ? "–" : `${fmtNumber(r.avg_drift_min, 1)} min`}
                </td>
                <td className={styles.num}>{fmtNumber(r.n_courses)}</td>
                {hasHeadway && (
                  <>
                    <td className={styles.num}>
                      {r.avg_observed_headway_min == null ? "–" : `${fmtNumber(r.avg_observed_headway_min, 1)} min`}
                    </td>
                    <td>
                      {cv == null ? "–" : cv < 0.3 ? "Régulière" : cv < 0.6 ? "Irrégulière" : "Passages en paquets"}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
