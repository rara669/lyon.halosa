"use client";

import { useEffect, useState } from "react";
import { Ago } from "@/components/Ago";
import { Card, EmptyState } from "@/components/Card";
import { LineChart } from "@/components/charts/LineChart";
import { LiveMap } from "@/components/map/LazyMaps";
import { StatRow, StatTile, StatusDot } from "@/components/StatTile";
import { fmtDay, fmtNumber, fmtPercent, fmtTime } from "@/lib/format";
import type { LiveData, RailLine, RailTrace, TclAlert, TclPassage } from "@/lib/queries";
import styles from "./live.module.css";

const REFRESH_MS = 60_000;

// Échelle Atmo → ton de la pastille (couleur + libellé, jamais la couleur seule)
const AQI_TONE: Record<string, "good" | "warning" | "serious" | "critical"> = {
  bon: "good",
  moyen: "good",
  dégradé: "warning",
  mauvais: "serious",
  "très mauvais": "critical",
  "extrêmement mauvais": "critical",
};

/** Récupère /api/live toutes les 60 s (en pause quand l'onglet est caché). */
function useLiveData(initial: LiveData) {
  const [data, setData] = useState(initial);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/live", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as LiveData;
        if (!cancelled) {
          setData(next);
          setStale(false);
        }
      } catch {
        // on garde l'affichage précédent, signalé comme "non à jour"
        if (!cancelled) setStale(true);
      }
    };
    const id = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return { data, stale };
}

export function LiveDashboard({
  initial,
  railLines,
  railTraces,
}: {
  initial: LiveData;
  railLines: RailLine[];
  railTraces: RailTrace[];
}) {
  const { data, stale } = useLiveData(initial);
  const { weather, air, velov, tcl } = data;
  const w = weather.current;
  const v = velov.summary;
  const shortTerm = tcl.alerts.filter((a) => a.is_short_term);

  return (
    <div className={styles.stack}>
      <p className={styles.status} role="status">
        <span className={stale ? styles.pulseOff : styles.pulse} aria-hidden="true" />
        {stale
          ? "Connexion perdue — affichage des dernières données reçues"
          : "En direct · mise à jour automatique toutes les minutes"}
      </p>

      <div className={styles.topRow}>
        <Card title="Météo à Lyon" aside={w && <Ago date={w.refreshed_at} />}>
          {w ? (
            <div className={styles.weatherNow}>
              <span className={styles.weatherEmoji} aria-hidden="true">
                {w.weather_emoji}
              </span>
              <StatTile
                hero
                label={w.weather_label ?? "Température"}
                value={`${fmtNumber(w.temperature_c, 1)}°`}
                detail={`Ressenti ${fmtNumber(w.apparent_temperature_c, 0)}° · humidité ${fmtNumber(w.relative_humidity_pct)} % · vent ${fmtNumber(w.wind_speed_kmh)} km/h`}
              />
            </div>
          ) : (
            <EmptyState>En attente du premier relevé météo.</EmptyState>
          )}
          {air && (
            <p className={styles.air}>
              <StatusDot tone={AQI_TONE[air.aqi_label] ?? "neutral"}>
                Air {air.aqi_label}
              </StatusDot>{" "}
              <span className="tabular">
                indice {fmtNumber(air.european_aqi)} · PM2.5 {fmtNumber(air.pm2_5_ugm3)} µg/m³ · NO₂{" "}
                {fmtNumber(air.no2_ugm3)} µg/m³
              </span>
            </p>
          )}
        </Card>

        <Card title="Vélo'v" aside={v?.refreshed_at && <Ago date={v.refreshed_at} />}>
          {v && v.n_stations > 0 ? (
            <StatRow>
              <StatTile
                label="Vélos disponibles"
                value={fmtNumber(v.available_bikes)}
                detail={`dont ${fmtNumber(v.available_ebikes)} électriques`}
              />
              <StatTile label="Places libres" value={fmtNumber(v.available_stands)} />
              <StatTile
                label="Stations vides"
                value={fmtNumber(v.n_empty_stations)}
                detail={`sur ${fmtNumber(v.n_open_stations)} ouvertes`}
              />
            </StatRow>
          ) : (
            <EmptyState>En attente du premier relevé Vélo&apos;v.</EmptyState>
          )}
        </Card>

        <Card title="Trafic TCL" aside={tcl.configured && <Ago date={tcl.refreshedAt} />}>
          {tcl.configured ? (
            <StatRow>
              {tcl.status && (
                <StatTile
                  label="À l'heure"
                  value={fmtPercent(tcl.status.on_time_share)}
                  detail={`${fmtNumber(tcl.status.n_vehicles)} véhicules · retard moyen ${fmtNumber(tcl.status.avg_delay_min, 1)} min`}
                />
              )}
              <StatTile
                label="Perturbations"
                value={
                  <StatusDot tone={shortTerm.length === 0 ? "good" : "serious"}>
                    {fmtNumber(shortTerm.length)}
                  </StatusDot>
                }
                detail={
                  shortTerm.length === 0
                    ? "Aucune perturbation ponctuelle"
                    : `${new Set(shortTerm.map((a) => a.line_code)).size} lignes concernées`
                }
              />
            </StatRow>
          ) : (
            <TclNotConfigured />
          )}
        </Card>
      </div>

      <section id="carte" className={styles.mapSection} aria-label="Carte en direct">
        <Card title="La carte en direct">
          <LiveMap
            stations={velov.stations}
            railLines={railLines}
            railTraces={railTraces}
            railTrains={data.railTrains}
          />
        </Card>
      </section>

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
              height={200}
              area
            />
          ) : (
            <EmptyState>Pas encore de prévisions.</EmptyState>
          )}
        </Card>

        <Card title="7 prochains jours">
          <ul className={styles.days}>
            {weather.days.map((d) => (
              <li key={String(d.forecast_date)}>
                <span className={styles.dayName}>{fmtDay(d.forecast_date)}</span>
                <span aria-hidden="true">{d.weather_emoji}</span>
                <span className={styles.dayLabel}>{d.weather_label}</span>
                <span className="tabular">
                  {fmtNumber(d.temperature_min_c, 0)}° / <strong>{fmtNumber(d.temperature_max_c, 0)}°</strong>
                </span>
                <span className={`${styles.dayRain} tabular`}>
                  {d.precipitation_sum_mm > 0 ? `${fmtNumber(d.precipitation_sum_mm, 1)} mm` : "—"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {tcl.configured && (shortTerm.length > 0 || tcl.passages.length > 0) && (
        <div className={styles.twoCols}>
          <Card title="Perturbations TCL" subtitle="Alertes ponctuelles (3 jours au plus) en cours">
            <AlertList alerts={shortTerm} />
          </Card>
          {tcl.passages.length > 0 && (
            <Card title="Prochains passages" subtitle="Grands pôles d'échange suivis">
              <PassageList passages={tcl.passages} />
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function TclNotConfigured() {
  return (
    <EmptyState>
      Le temps réel TCL demande un compte gratuit data.grandlyon.com. Il s&apos;active dès que{" "}
      <code>GRANDLYON_USER</code> et <code>GRANDLYON_PASSWORD</code> sont renseignés : les alertes
      et les prochains passages apparaîtront ici.
    </EmptyState>
  );
}

function LineBadge({ code, color }: { code: string | null; color: string | null }) {
  return (
    <span className={styles.lineBadge}>
      <span className={styles.lineSwatch} style={{ background: color ?? "var(--axis)" }} />
      {code ?? "?"}
    </span>
  );
}

function AlertList({ alerts }: { alerts: TclAlert[] }) {
  if (alerts.length === 0) {
    return (
      <EmptyState>
        <StatusDot tone="good">Aucune perturbation signalée sur le réseau.</StatusDot>
      </EmptyState>
    );
  }
  return (
    <ul className={styles.alerts}>
      {alerts.slice(0, 12).map((a) => (
        <li key={a.alert_key}>
          <LineBadge code={a.line_code} color={a.color_hex} />
          <div>
            <p className={styles.alertTitle}>{a.title ?? a.alert_type}</p>
            {a.ends_at && <p className={styles.muted}>Jusqu&apos;à {fmtDay(a.ends_at)} {fmtTime(a.ends_at)}</p>}
          </div>
        </li>
      ))}
      {alerts.length > 12 && <li className={styles.muted}>+ {alerts.length - 12} autres alertes</li>}
    </ul>
  );
}

function PassageList({ passages }: { passages: TclPassage[] }) {
  if (passages.length === 0) return <EmptyState>Aucun passage imminent.</EmptyState>;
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
