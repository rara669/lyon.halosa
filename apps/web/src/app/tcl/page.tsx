import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Ago } from "@/components/Ago";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { BarChart } from "@/components/charts/BarChart";
import { LineChart } from "@/components/charts/LineChart";
import { TclNetworkMap } from "@/components/map/LazyMaps";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import type { SearchParams } from "@/components/RangeFilter";
import { StatRow, StatTile, StatusDot } from "@/components/StatTile";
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
} from "@/lib/queries";
import styles from "./tcl.module.css";

export const metadata: Metadata = { title: "Réseau TCL" };

const DAY_TYPES = [
  { key: "semaine", label: "En semaine" },
  { key: "vendredi", label: "Vendredi" },
  { key: "samedi", label: "Samedi" },
  { key: "dimanche", label: "Dimanche" },
] as const;

function LineBadge({ code, color }: { code: string; color: string | null }) {
  return (
    <span className={styles.badge}>
      <span className={styles.swatch} style={{ background: color ?? "var(--axis)" }} aria-hidden="true" />
      {code}
    </span>
  );
}

export default function TclPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader eyebrow="Transports · TCL" title="Le réseau TCL à la loupe">
        <p>
          Métro, tram, funiculaire et ~800 lignes de bus : la carte complète du réseau, l&apos;état
          du trafic, l&apos;offre théorique (horaires GTFS) et la ponctualité mesurée en temps réel.
        </p>
      </PageHeader>
      <PageBody>
        <Suspense fallback={<CardSkeleton title="Le réseau" />}>
          <NetworkSection />
        </Suspense>

        <h2 className={styles.h2} id="trafic">Trafic</h2>
        <Suspense fallback={<CardSkeleton title="Trafic" />}>
          <TrafficSection />
        </Suspense>

        <h2 className={styles.h2} id="horaires">Horaires et offre</h2>
        <Suspense fallback={<CardSkeleton title="Horaires" />}>
          <ScheduleSection searchParams={searchParams} />
        </Suspense>

        <h2 className={styles.h2} id="ponctualite">Ponctualité</h2>
        <Suspense fallback={<CardSkeleton title="Ponctualité" />}>
          <PunctualitySection />
        </Suspense>
      </PageBody>
    </>
  );
}

const SOURCE_LABEL = {
  grandlyon: "source officielle data.grandlyon.com",
  bus_tracker: "flux GTFS-RT bus-tracker.fr (dérivé des données SIRI de SYTRAL Mobilités)",
} as const;

async function NetworkSection() {
  const [summary, status] = await Promise.all([getTclNetworkSummary(), getTclNetworkStatus()]);
  if (!summary) return <Unavailable />;
  const byMode = Object.fromEntries(summary.modes.map((m) => [m.mode_label, m.n_lines]));

  return (
    <>
      <Card title="Le réseau en chiffres" subtitle="Référentiels open data, mis à jour chaque nuit">
        <StatRow>
          <StatTile
            label="Lignes"
            value={fmtNumber(summary.modes.reduce((s, m) => s + m.n_lines, 0))}
            detail={`${byMode["Métro"] ?? 0} métro · ${byMode["Funiculaire"] ?? 0} funiculaire · ${byMode["Tramway"] ?? 0} tram · ${byMode["Bus"] ?? 0} bus`}
          />
          <StatTile
            label="Arrêts"
            value={fmtNumber(summary.n_stops)}
            detail={`dont ${fmtNumber(summary.n_rail_stops)} stations métro/tram`}
          />
          <StatTile
            label="Arrêts accessibles PMR"
            value={fmtPercent(summary.n_stops ? summary.n_accessible_stops / summary.n_stops : null)}
            detail={`${fmtNumber(summary.n_accessible_stops)} arrêts`}
          />
          <StatTile
            label="Parcs relais"
            value={fmtNumber(summary.n_park_rides)}
            detail={`${fmtNumber(summary.park_ride_capacity)} places de stationnement`}
          />
        </StatRow>
      </Card>
      {status && (
        <Card
          title="Le réseau en ce moment"
          subtitle={`Temps réel : ${SOURCE_LABEL.bus_tracker}`}
          aside={<Ago date={status.refreshed_at} />}
        >
          <StatRow>
            <StatTile label="Véhicules en circulation" value={fmtNumber(status.n_vehicles)} />
            <StatTile
              label="Courses à l'heure"
              value={fmtPercent(status.on_time_share)}
              detail="entre 1 min d'avance et 3 min de retard"
            />
            <StatTile
              label="Retard moyen"
              value={`${fmtNumber(status.avg_delay_min, 1)} min`}
              detail={`sur ${fmtNumber(status.n_trips)} courses`}
            />
            <StatTile
              label="Plus de 5 min de retard"
              value={fmtNumber(status.n_trips_over_5min)}
              detail="courses"
            />
          </StatRow>
        </Card>
      )}
      <Card
        title="Carte complète du réseau"
        subtitle="Toutes les lignes dans leurs couleurs officielles — cherchez une ligne pour l'isoler"
      >
        <TclNetworkMap />
      </Card>
    </>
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

  return (
    <Grid min={400}>
      <Card
        title="Perturbations en cours"
        subtitle={source ? `Alertes ponctuelles (3 jours au plus) — ${SOURCE_LABEL[source]}` : undefined}
      >
        {shortTerm.length === 0 ? (
          <EmptyState>
            <StatusDot tone="good">Aucune perturbation ponctuelle en cours.</StatusDot>
          </EmptyState>
        ) : (
          <ul className={styles.alerts}>
            {shortTerm.slice(0, 15).map((a) => (
              <li key={a.alert_key}>
                <LineBadge code={a.line_code ?? "arrêt"} color={a.color_hex} />
                <span>{a.title ?? a.alert_type}</span>
              </li>
            ))}
            {shortTerm.length > 15 && (
              <li className={styles.muted}>+ {shortTerm.length - 15} autres perturbations</li>
            )}
          </ul>
        )}
        {longTerm.length > 0 && (
          <details className={styles.details}>
            <summary>
              {fmtNumber(longTerm.length)} informations de longue durée (travaux, déviations…)
            </summary>
            <ul className={styles.alerts}>
              {longTerm.slice(0, 40).map((a) => (
                <li key={a.alert_key}>
                  <LineBadge code={a.line_code ?? "arrêt"} color={a.color_hex} />
                  <span>{a.title ?? a.alert_type}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>
      <Card
        title="Lignes les plus perturbées"
        subtitle="Part du temps avec une perturbation ponctuelle, depuis le début de la collecte (30 j max)"
      >
        {byLine.length > 0 ? (
          <BarChart
            caption="Lignes TCL les plus souvent perturbées"
            rows={byLine.map((l) => ({
              label: `${l.mode_label ?? ""} ${l.line_code}`.trim(),
              values: { share: l.disrupted_share },
            }))}
            series={[{ key: "share", label: "Part du temps perturbée", color: "var(--series-1)" }]}
            valueFormat="percent"
          />
        ) : (
          <EmptyState>Pas encore assez d&apos;historique.</EmptyState>
        )}
        <p className={styles.more}>
          <Link href="/historique/tcl">Historique des perturbations →</Link>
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
      <p className={styles.muted}>Source : {feedLabel}.</p>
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
        <button type="submit">Afficher</button>
      </form>

      <Grid min={420}>
        <Card
          title={`Fréquence — ${selected.mode_label} ${selected.line_code}`}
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
                  <th scope="col">Premier</th>
                  <th scope="col">Dernier</th>
                  <th scope="col">Départs</th>
                </tr>
              </thead>
              <tbody>
                {DAY_TYPES.map((d) => {
                  const s = schedule.spans.find((x) => x.day_type === d.key);
                  return (
                    <tr key={d.key}>
                      <td>{d.label}</td>
                      <td className="tabular">{s?.first_departure ?? "–"}</td>
                      <td className="tabular">
                        {s ? `${s.last_departure}${s.last_departure_s >= 86400 ? " (nuit)" : ""}` : "–"}
                      </td>
                      <td className="tabular">{s ? fmtNumber(s.n_departures) : "pas de service"}</td>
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
            {[...nightByLine.values()].map((n) => (
              <li key={n.line_code}>
                <Link href={`/tcl?ligne=${encodeURIComponent(n.line_code)}#horaires`}>
                  <LineBadge code={n.line_code} color={n.color_hex} />
                </Link>
                <span className={styles.muted}>
                  dernier départ {n.last_departure} ({n.day_type})
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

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
  return (
    <Card
      title="Ponctualité par ligne, 7 derniers jours"
      subtitle={
        source === "grandlyon"
          ? "Grands pôles suivis — prochains passages officiels comparés aux horaires GTFS"
          : `Tout le réseau — retard de chaque course, ${SOURCE_LABEL.bus_tracker}`
      }
    >
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Ligne</th>
              <th scope="col">Courses suivies</th>
              <th scope="col">Retard moyen</th>
              <th scope="col">À l&apos;heure</th>
              <th scope="col">Retard pris</th>
              <th scope="col">Intervalle observé</th>
              <th scope="col">Régularité</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const cv = r.headway_cv;
              return (
                <tr key={r.line_code}>
                  <td>
                    <LineBadge code={r.line_code} color={r.color_hex} />
                  </td>
                  <td className="tabular">{fmtNumber(r.n_courses)}</td>
                  <td className="tabular">
                    {r.avg_delay_min == null ? "–" : `${fmtNumber(r.avg_delay_min, 1)} min`}
                  </td>
                  <td className="tabular">{fmtPercent(r.on_time_share)}</td>
                  <td className="tabular">
                    {r.avg_drift_min == null ? "–" : `${fmtNumber(r.avg_drift_min, 1)} min`}
                  </td>
                  <td className="tabular">
                    {r.avg_observed_headway_min == null ? "–" : `${fmtNumber(r.avg_observed_headway_min, 1)} min`}
                  </td>
                  <td>
                    {cv == null ? (
                      "–"
                    ) : (
                      <StatusDot tone={cv < 0.3 ? "good" : cv < 0.6 ? "warning" : "critical"}>
                        {cv < 0.3 ? "Régulière" : cv < 0.6 ? "Irrégulière" : "Passages en paquets"}
                      </StatusDot>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className={styles.more}>
        « Retard moyen » = retard de chaque course en fin de suivi (heure estimée − horaire
        théorique) ; « à l&apos;heure » = entre 1 min d&apos;avance et 3 min de retard.
        « Retard pris » = évolution du retard pendant le suivi de la course. Régularité :
        disponible avec la source officielle (intervalles entre passages aux arrêts suivis).
        Régularité = variabilité des intervalles entre passages (coefficient de variation). Recalculé
        chaque heure par dbt.
      </p>
    </Card>
  );
}
