"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertGroups } from "@/components/AlertGroups";
import { Board, type BoardRow, type BoardState } from "@/components/board/Board";
import { Card, EmptyState } from "@/components/Card";
import { LineChart } from "@/components/charts/LineChart";
import { LineBadge } from "@/components/LineBadge";
import { LiveMap } from "@/components/map/LazyMaps";
import { Band, PageBody } from "@/components/PageHeader";
import { WeatherIcon } from "@/components/WeatherIcon";
import { fmtDay, fmtNumber, fmtPercent, fmtTime } from "@/lib/format";
import type { PipelineSummary } from "@/lib/health";
import type { LiveData, RailLine, RailTrace, TclPassage } from "@/lib/queries";
import styles from "./live.module.css";

const REFRESH_MS = 60_000;

// Âge (min) au-delà duquel une ligne du tableau passe « en retard » : ~2× la fréquence de collecte.
const MAX_AGE_MIN = { weather: 35, air: 130, velov: 15, tcl: 10, dbt: 130 };

// Échelle de l'indice européen → la ligne « Air » passe en alerte au-delà de « moyen »
const AQI_BAD = new Set(["dégradé", "mauvais", "très mauvais", "extrêmement mauvais"]);

/** Récupère /api/live toutes les 60 s (en pause quand l'onglet est caché). */
function useLiveData(initial: LiveData) {
  const [data, setData] = useState(initial);
  const [stale, setStale] = useState(false);
  const [nextAt, setNextAt] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const schedule = () => setNextAt(Date.now() + REFRESH_MS);
    const refresh = async () => {
      if (document.hidden) return;
      schedule();
      try {
        const res = await fetch("/api/live", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as LiveData;
        if (!cancelled) {
          setData(next);
          setStale(false);
        }
      } catch {
        // on garde l'affichage précédent, signalé comme « connexion perdue »
        if (!cancelled) setStale(true);
      }
    };
    schedule();
    const id = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return { data, stale, nextAt };
}

/** Horloge client (null avant montage : le rendu serveur n'en dépend pas). */
function useNow(intervalMs: number) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const ageMin = (d: Date | string | null | undefined, now: number | null) =>
  d && now !== null ? (now - new Date(d).getTime()) / 60_000 : null;

/** État d'une ligne : en retard si trop vieille, sinon l'état métier fourni. */
function freshState(
  date: Date | string | null | undefined,
  maxAge: number,
  now: number | null,
  otherwise: BoardState = { tone: "ok", label: "À jour" },
): BoardState | undefined {
  if (!date) return { tone: "off", label: "En attente" };
  const age = ageMin(date, now);
  if (age === null) return undefined;
  return age > maxAge ? { tone: "late", label: "En retard" } : otherwise;
}

export function LiveDashboard({
  initial,
  railLines,
  railTraces,
  pipeline,
}: {
  initial: LiveData;
  railLines: RailLine[];
  railTraces: RailTrace[];
  pipeline: PipelineSummary | null;
}) {
  const { data, stale, nextAt } = useLiveData(initial);
  const clock = useNow(1000);
  // Avant montage : l'heure de génération des données (rendu serveur identique au client)
  const now = clock ?? Date.parse(data.generatedAt);
  const { weather, air, velov, tcl } = data;
  const w = weather.current;
  const v = velov.summary;
  const shortTerm = tcl.alerts.filter((a) => a.is_short_term);
  const nLines = new Set(shortTerm.map((a) => a.line_code)).size;
  const countdown = nextAt && clock ? Math.max(0, Math.round((nextAt - clock) / 1000)) : null;

  const rows: BoardRow[] = [
    {
      key: "meteo",
      time: w?.refreshed_at,
      label: (
        <span className={styles.boardLabel}>
          <WeatherIcon emoji={w?.weather_emoji} size={22} />
          Météo{w?.weather_label ? ` · ${w.weather_label.toLowerCase()}` : ""}
        </span>
      ),
      value: w ? `${fmtNumber(w.temperature_c, 1)}°` : "––",
      detail: w
        ? `ressenti ${fmtNumber(w.apparent_temperature_c, 0)}° · humidité ${fmtNumber(w.relative_humidity_pct)} % · vent ${fmtNumber(w.wind_speed_kmh)} km/h`
        : "en attente du premier relevé",
      state: freshState(w?.refreshed_at, MAX_AGE_MIN.weather, now),
      href: "/historique/meteo",
    },
    {
      key: "velov",
      time: v?.refreshed_at,
      label: "Vélo'v disponibles",
      value: v && v.n_stations > 0 ? fmtNumber(v.available_bikes) : "––",
      unit: v && v.n_stations > 0 ? "vélos" : undefined,
      detail:
        v && v.n_stations > 0
          ? `${fmtNumber(v.available_ebikes)} électriques · ${fmtNumber(v.available_stands)} places libres · ${fmtNumber(v.n_empty_stations)} stations vides sur ${fmtNumber(v.n_open_stations)}`
          : "en attente du premier relevé",
      state: freshState(v?.refreshed_at, MAX_AGE_MIN.velov, now),
      href: "/historique/velov",
    },
    tcl.configured
      ? {
          key: "tcl",
          time: tcl.refreshedAt,
          label: "TCL à l'heure",
          value: tcl.status ? fmtPercent(tcl.status.on_time_share) : "––",
          unit: tcl.status ? "des courses" : undefined,
          detail: tcl.status
            ? `${fmtNumber(tcl.status.n_vehicles)} véhicules · retard moyen ${fmtNumber(tcl.status.avg_delay_min, 1)} min`
            : undefined,
          state: freshState(
            tcl.refreshedAt,
            MAX_AGE_MIN.tcl,
            now,
            shortTerm.length > 0
              ? { tone: "late", label: `${fmtNumber(shortTerm.length)} perturb.` }
              : { tone: "ok", label: "Trafic normal" },
          ),
          href: "/tcl",
        }
      : {
          key: "tcl",
          label: "TCL temps réel",
          value: "––",
          detail: "compte data.grandlyon.com à configurer",
          state: { tone: "off", label: "Non configuré" },
          href: "/tcl",
        },
    {
      key: "air",
      time: air?.refreshed_at,
      label: "Qualité de l'air",
      value: air ? fmtNumber(air.european_aqi) : "––",
      unit: air ? "indice européen" : undefined,
      detail: air
        ? `air ${air.aqi_label} · PM2.5 ${fmtNumber(air.pm2_5_ugm3)} µg/m³ · NO₂ ${fmtNumber(air.no2_ugm3)} µg/m³`
        : "en attente du premier relevé",
      state: freshState(
        air?.refreshed_at,
        MAX_AGE_MIN.air,
        now,
        air && AQI_BAD.has(air.aqi_label)
          ? { tone: "late", label: `Air ${air.aqi_label}` }
          : { tone: "ok", label: "À jour" },
      ),
      href: "/historique/air",
    },
  ];
  if (pipeline) {
    const allTests = pipeline.tests > 0 && pipeline.testsPassed === pipeline.tests;
    rows.push({
      key: "pipelines",
      time: pipeline.runAt,
      label: "Tests de qualité dbt",
      value: `${pipeline.testsPassed}/${pipeline.tests}`,
      unit: "réussis",
      // même décompte que /sante : à jour sur le total, en signalant celles jamais collectées
      detail: `${fmtNumber(pipeline.models)} modèles reconstruits · ${fmtNumber(pipeline.sourcesOk)} sources à jour sur ${fmtNumber(pipeline.sourcesTotal)}${
        pipeline.sourcesTotal > pipeline.sourcesCollected
          ? ` (${fmtNumber(pipeline.sourcesTotal - pipeline.sourcesCollected)} pas encore collectées)`
          : ""
      }`,
      state: freshState(
        pipeline.runAt,
        MAX_AGE_MIN.dbt,
        now,
        allTests ? { tone: "ok", label: "Tests OK" } : { tone: "late", label: "Tests KO" },
      ),
      href: "/sante",
    });
  }

  return (
    <>
      <Band>
        <p className={styles.status}>
          <span className={stale ? styles.pulseOff : styles.pulse} aria-hidden="true" />
          {/* Seul l'état du flux est annoncé ; le compte à rebours, qui change chaque
              seconde, reste hors de la région live (sinon une annonce par seconde). */}
          <span role="status">
            {stale ? "Connexion perdue\u00a0: affichage des dernières données reçues" : "En direct"}
          </span>
          {!stale && (
            <span className={styles.countdown} aria-hidden="true">
              {countdown === null ? "" : ` · prochaine mise à jour dans ${countdown}\u00a0s`}
            </span>
          )}
        </p>
        <Board rows={rows} caption="État de Lyon en ce moment, source par source" />
      </Band>

      <PageBody>
        <div className={styles.mapRow}>
          <section id="carte" className={styles.mapSection} aria-labelledby="carte-titre">
            <Card title="La carte en direct" aside={<Link href="/tcl">Le réseau TCL en détail</Link>}>
              <h2 id="carte-titre" className="visually-hidden">
                La carte en direct
              </h2>
              <LiveMap
                stations={velov.stations}
                railLines={railLines}
                railTraces={railTraces}
                railTrains={data.railTrains}
              />
            </Card>
          </section>

          <Card
            title="Perturbations"
            aside={
              shortTerm.length > 0 ? `${fmtNumber(shortTerm.length)} alertes · ${nLines} lignes` : undefined
            }
          >
            {tcl.configured ? <AlertGroups alerts={shortTerm} moreHref="/tcl#trafic" /> : <TclNotConfigured />}
          </Card>
        </div>

        <div className={styles.twoCols}>
          <Card title="Température, prochaines 24 h">
            {weather.hours.length > 0 ? (
              <LineChart
                caption="Température prévue sur les 24 prochaines heures"
                data={weather.hours}
                x="forecast_at"
                series={[{ key: "temperature_c", label: "Température", color: "var(--series-1)" }]}
                xFormat="hour"
                tooltipXFormat="datetime"
                yFormat="celsius"
                height={240}
                area
              />
            ) : (
              <EmptyState>Pas encore de prévisions.</EmptyState>
            )}
          </Card>

          <Card title="7 prochains jours">
            <table className={styles.days}>
              <caption className="visually-hidden">Prévisions sur 7 jours</caption>
              <thead>
                <tr>
                  <th scope="col">Jour</th>
                  <th scope="col">Temps</th>
                  <th scope="col" className={styles.num}>
                    Min / max
                  </th>
                  <th scope="col" className={styles.num}>
                    Pluie
                  </th>
                </tr>
              </thead>
              <tbody>
                {weather.days.map((d) => (
                  <tr key={String(d.forecast_date)}>
                    <th scope="row" className={styles.dayName}>
                      {fmtDay(d.forecast_date)}
                    </th>
                    <td>
                      <span className={styles.sky}>
                        <WeatherIcon emoji={d.weather_emoji} size={20} />
                        {d.weather_label}
                      </span>
                    </td>
                    <td className={styles.num}>
                      <span className={styles.min}>{fmtNumber(d.temperature_min_c, 0)}°</span> /{" "}
                      <strong>{fmtNumber(d.temperature_max_c, 0)}°</strong>
                    </td>
                    <td className={`${styles.num} ${styles.rain}`}>
                      {d.precipitation_sum_mm > 0 ? `${fmtNumber(d.precipitation_sum_mm, 1)} mm` : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>

        {tcl.configured && tcl.passages.length > 0 && (
          <Card title="Prochains passages" subtitle="Grands pôles d'échange suivis">
            <PassageList passages={tcl.passages} />
          </Card>
        )}
      </PageBody>
    </>
  );
}

function TclNotConfigured() {
  return (
    <EmptyState>
      Le temps réel TCL demande un compte gratuit data.grandlyon.com. Il s&apos;active dès que{" "}
      <code>GRANDLYON_USER</code> et <code>GRANDLYON_PASSWORD</code> sont renseignés.
    </EmptyState>
  );
}

function PassageList({ passages }: { passages: TclPassage[] }) {
  const byStop = new Map<string, TclPassage[]>();
  for (const p of passages) {
    const key = p.stop_name ?? "Arrêt";
    byStop.set(key, [...(byStop.get(key) ?? []), p]);
  }
  return (
    <div className={styles.stops}>
      {[...byStop.entries()].map(([stop, list]) => (
        <div key={stop}>
          <h3 className={styles.stopName}>{stop}</h3>
          <ul className={styles.passages}>
            {list.slice(0, 8).map((p, i) => (
              <li key={i}>
                <LineBadge code={p.line_code} color={p.color_hex} />
                <span className={styles.direction}>{p.direction}</span>
                <span className="tabular">{p.wait_label ?? fmtTime(p.passes_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

