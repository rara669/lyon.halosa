import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { BarChart } from "@/components/charts/BarChart";
import { LineChart } from "@/components/charts/LineChart";
import { NightlifeMap } from "@/components/map/LazyMaps";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { Board, type BoardRow } from "@/components/board/Board";
import { StatRow, StatTile } from "@/components/StatTile";
import { fmtNumber, fmtPercent, fmtSigned } from "@/lib/format";
import {
  getAirVsWeather,
  getDelayByHour,
  getDisruptionsVsWeather,
  getForecastAccuracy,
  getVelovAtRisk,
  getNightlifeByZone,
  getNightlifeVenues,
  getVelovHourlyProfile,
  getVelovWeatherEffect,
  type AirWeatherEffect,
  type DisruptionWeather,
} from "@/lib/queries";
import styles from "./analyses.module.css";

export const metadata: Metadata = { title: "Analyses" };

const MIN_HOURS = 12; // en dessous, l'échantillon est trop faible pour conclure
const MIN_PROFILE_HOURS = 6; // heures de la journée couvertes avant de tracer une « journée type »

/** « point » au singulier sous 2, « points » au-delà (règle française). */
const points = (v: number) => (Math.abs(v) >= 2 ? "\u00a0points" : "\u00a0point");

export default function AnalysesPage() {
  return (
    <>
      <PageHeader
        title="Croiser les sources pour comprendre la ville"
        board={
          <Suspense fallback={null}>
            <AnalysesBoard />
          </Suspense>
        }
      >
        <p>
          C&apos;est là que l&apos;historique prend son sens : chaque analyse est un modèle dbt
          testé (<code>mart_*</code>), recalculé toutes les heures à partir des faits historisés.
        </p>
      </PageHeader>
      <PageBody>
        <section className={styles.section} id="pluie-velov" aria-labelledby="velov-meteo">
          <h2 id="velov-meteo" className={styles.h2}>
            La pluie fait-elle descendre les Lyonnais de leur Vélo&apos;v ?
          </h2>
          <Suspense fallback={<CardSkeleton title="Chargement…" />}>
            <VelovWeather />
          </Suspense>
        </section>

        <section className={styles.section} aria-labelledby="tcl-meteo">
          <h2 id="tcl-meteo" className={styles.h2}>
            Le réseau TCL est-il plus perturbé par mauvais temps ?
          </h2>
          <Suspense fallback={<CardSkeleton title="Chargement…" />}>
            <TclWeather />
          </Suspense>
        </section>

        <section className={styles.section} id="prevision-velov" aria-labelledby="prevision">
          <h2 id="prevision" className={styles.h2}>
            Trouvera-t-on un Vélo&apos;v dans une heure ?
          </h2>
          <Suspense fallback={<CardSkeleton title="Chargement…" />}>
            <VelovForecast />
          </Suspense>
        </section>

        <section className={styles.section} id="retards-tcl" aria-labelledby="retards">
          <h2 id="retards" className={styles.h2}>
            À quelle heure les TCL prennent-ils du retard ?
          </h2>
          <Suspense fallback={<CardSkeleton title="Chargement…" />}>
            <TclDelays />
          </Suspense>
        </section>

        <section className={styles.section} id="air-meteo" aria-labelledby="air">
          <h2 id="air" className={styles.h2}>
            Le vent et la pluie nettoient-ils l&apos;air lyonnais ?
          </h2>
          <Suspense fallback={<CardSkeleton title="Chargement…" />}>
            <AirWeather />
          </Suspense>
        </section>

        <Card title="Fête des Lumières et jours fériés" subtitle="Effet des jours particuliers sur la ville">
          <p className={styles.prose}>
            Vélo&apos;v et retards TCL heure par heure pendant la Fête des Lumières, comparés au
            même jour de la semaine sur les semaines ordinaires.{" "}
            <Link href="/analyses/jours-speciaux">Voir l&apos;analyse →</Link>
          </p>
        </Card>

        <section className={styles.section} id="vie-nocturne" aria-labelledby="nuit">
          <h2 id="nuit" className={styles.h2}>
            Où sort-on à Lyon, et comment rentre-t-on ?
          </h2>
          <Suspense fallback={<CardSkeleton title="Chargement…" />}>
            <Nightlife />
          </Suspense>
        </section>
      </PageBody>
    </>
  );
}

async function VelovWeather() {
  const [effect, profile] = await Promise.all([getVelovWeatherEffect(), getVelovHourlyProfile()]);
  if (!effect || !profile) return <Unavailable />;

  const rain = effect.find((e) => e.precipitation_bucket === "pluie");
  const drizzle = effect.find((e) => e.precipitation_bucket === "bruine");
  const enough = (rain?.n_hours ?? 0) >= MIN_HOURS;

  // pivot : une ligne par heure de la journée, une colonne par condition
  const byHour = new Map<number, { hour_of_day: number; sec?: number; pluie?: number }>();
  for (const p of profile) {
    const row = byHour.get(p.hour_of_day) ?? { hour_of_day: p.hour_of_day };
    row[p.precipitation_bucket] = p.avg_docked_share;
    byHour.set(p.hour_of_day, row);
  }
  const profileRows = [...byHour.values()].sort((a, b) => a.hour_of_day - b.hour_of_day);

  return (
    <>
      <Card title="Méthode">
        <p className={styles.prose}>
          On compare la part de vélos restés en station par temps de pluie et par temps sec,{" "}
          <strong>à heure de la journée et type de jour égaux</strong> : il pleut plus souvent la
          nuit, quand personne ne roule de toute façon ; une comparaison brute confondrait météo
          et heure. Un écart positif signifie que plus de vélos restent garés, donc qu&apos;on
          roule moins.
        </p>
        <p className={styles.finding}>
          {rain && enough ? (
            <>
              Par temps de pluie (≥ 1 mm/h), la part de vélos en station est en moyenne de{" "}
              <strong>{fmtSigned(rain.docked_share_delta_pts, 1, points(rain.docked_share_delta_pts))}</strong> par rapport
              au temps sec, sur {fmtNumber(rain.n_hours)} heures pluvieuses observées.
            </>
          ) : (
            <>
              Échantillon encore trop faible ({fmtNumber(rain?.n_hours ?? 0)} heure(s) de pluie
              observée(s), il en faut au moins {MIN_HOURS}) : le résultat se précisera au fil des
              jours de collecte.
            </>
          )}
        </p>
      </Card>
      <Grid min={400}>
        <Card title="Écart vs temps sec" subtitle="Points de % de vélos en station, à heure égale">
          {rain || drizzle ? (
            <BarChart
              caption="Écart de part de vélos en station par rapport au temps sec"
              rows={[drizzle, rain]
                .filter((e) => e !== undefined)
                .map((e) => ({
                  label: `${e.precipitation_bucket === "pluie" ? "Pluie" : "Bruine"} (${fmtNumber(e.n_hours)} h)`,
                  values: { delta: e.docked_share_delta_pts },
                }))}
              series={[{ key: "delta", label: "Écart", color: "var(--series-1)" }]}
              valueFormat="pts"
              signed
            />
          ) : (
            <EmptyState>Aucune heure pluvieuse observée depuis le début de la collecte.</EmptyState>
          )}
        </Card>
        <Card title="Journée type" subtitle="Part de vélos en station selon l'heure">
          <LineChart
            caption="Part de vélos en station selon l'heure, temps sec et pluie"
            data={profileRows}
            x="hour_of_day"
            series={[
              { key: "sec", label: "Temps sec", color: "var(--series-1)" },
              { key: "pluie", label: "Pluie", color: "var(--series-2)" },
            ]}
            xFormat="hourOfDay"
            yFormat="percent"
            height={220}
            minPoints={MIN_PROFILE_HOURS}
            emptyText={
              <>
                Le profil apparaîtra quand au moins {MIN_PROFILE_HOURS} heures de la journée auront
                été observées ({fmtNumber(profileRows.length)} pour l&apos;instant).
              </>
            }
          />
        </Card>
      </Grid>
    </>
  );
}

/** Source des alertes, heure par heure : officielle si elle a des relevés, sinon le secours. */
function disruptionSource(rows: DisruptionWeather[]): string {
  const official = rows.reduce((s, r) => s + r.n_hours_grandlyon, 0);
  const fallback = rows.reduce((s, r) => s + r.n_hours_bus_tracker, 0);
  if (official && fallback) {
    return `alertes officielles data.grandlyon.com (${fmtNumber(official)} h), sinon flux GTFS-RT bus-tracker.fr (${fmtNumber(fallback)} h)`;
  }
  return official ? "alertes officielles data.grandlyon.com" : "alertes du flux GTFS-RT bus-tracker.fr";
}

async function TclWeather() {
  const rows = await getDisruptionsVsWeather();
  if (!rows) return <Unavailable />;
  const precip = rows.filter((r) => r.dimension === "précipitations");
  const temp = rows.filter((r) => r.dimension === "température");
  // chaque heure couverte apparaît une fois par dimension : on compte sur les précipitations
  const hours = precip.reduce((s, r) => s + r.n_hours, 0);
  if (hours < MIN_HOURS) {
    return (
      <EmptyState>
        Historique encore trop court ({fmtNumber(hours)} h de relevés croisés avec la météo, il
        en faut {MIN_HOURS}) : l&apos;analyse apparaîtra d&apos;elle-même. Les alertes sont
        relevées toutes les 2 minutes, heure par heure depuis la source officielle
        data.grandlyon.com quand elle répond, sinon depuis le flux public GTFS-RT
        bus-tracker.fr.
      </EmptyState>
    );
  }
  const source = disruptionSource(precip);
  const order = ["sec", "bruine", "pluie", "< 0 °C", "0–10 °C", "10–20 °C", "20–30 °C", "≥ 30 °C"];
  const sort = (a: { bucket: string }, b: { bucket: string }) =>
    order.indexOf(a.bucket) - order.indexOf(b.bucket);
  const toRows = (list: DisruptionWeather[]) =>
    [...list].sort(sort).map((r) => ({
      label: `${r.bucket} · ${fmtNumber(r.n_hours)} h`,
      values: { alerts: r.avg_active_alerts },
    }));

  return (
    <Grid min={400}>
      <Card title="Selon la pluie" subtitle={`Alertes ponctuelles actives en moyenne, par heure · ${source}`}>
        <BarChart
          caption="Alertes TCL actives selon les précipitations"
          rows={toRows(precip)}
          series={[{ key: "alerts", label: "Alertes actives", color: "var(--series-1)" }]}
          valueFormat="dec1"
          comparison
        />
      </Card>
      <Card title="Selon la température" subtitle={`Alertes ponctuelles actives en moyenne, par heure · ${source}`}>
        <BarChart
          caption="Alertes TCL actives selon la température"
          rows={toRows(temp)}
          series={[{ key: "alerts", label: "Alertes actives", color: "var(--series-1)" }]}
          valueFormat="dec1"
          comparison
        />
      </Card>
    </Grid>
  );
}

async function Nightlife() {
  const [zones, venues] = await Promise.all([getNightlifeByZone(), getNightlifeVenues()]);
  if (!zones || !venues) return <Unavailable />;
  if (zones.length === 0) {
    return <EmptyState>Les lieux OpenStreetMap sont chargés chaque nuit.</EmptyState>;
  }
  const top = zones.filter((z) => z.n_venues > 0).slice(0, 12);

  return (
    <>
      <Card
        title="Bars, pubs et boîtes de nuit"
        subtitle={`${fmtNumber(venues.length)} lieux recensés dans OpenStreetMap, par quartier`}
      >
        <NightlifeMap venues={venues} />
      </Card>
      <Grid min={400}>
        <Card title="Lieux par quartier" subtitle="Les 12 quartiers les mieux dotés">
          <BarChart
            caption="Nombre de lieux de vie nocturne par quartier"
            rows={top.map((z) => ({
              label: z.zone_name,
              values: { clubs: z.n_nightclubs, bars: z.n_bars, pubs: z.n_pubs },
            }))}
            series={[
              { key: "clubs", label: "Boîtes de nuit", color: "var(--series-1)" },
              { key: "bars", label: "Bars", color: "var(--series-2)" },
              { key: "pubs", label: "Pubs", color: "var(--series-3)" },
            ]}
            valueFormat="int"
          />
        </Card>
        <Card title="Densité et accès" subtitle="Lieux au km², arrêts TCL et stations Vélo'v">
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Quartier</th>
                  <th scope="col">Lieux / km²</th>
                  <th scope="col">Arrêts métro/tram</th>
                  <th scope="col">Stations Vélo&apos;v</th>
                  <th scope="col">Soirées (30 j)</th>
                </tr>
              </thead>
              <tbody>
                {[...top]
                  .sort((a, b) => b.venues_per_km2 - a.venues_per_km2)
                  .map((z) => (
                    <tr key={z.zone_id}>
                      <td>{z.zone_name}</td>
                      <td className="tabular">{fmtNumber(z.venues_per_km2, 1)}</td>
                      <td className="tabular">{fmtNumber(z.n_rail_stops)}</td>
                      <td className="tabular">{fmtNumber(z.n_velov_stations)}</td>
                      <td className="tabular">{fmtNumber(z.n_upcoming_nightlife_events)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      </Grid>
    </>
  );
}

const MIN_PREDICTIONS = 500; // en dessous, le score n'est pas encore significatif

async function VelovForecast() {
  const [accuracy, atRisk] = await Promise.all([getForecastAccuracy(), getVelovAtRisk(8)]);
  if (!accuracy || !atRisk) return <Unavailable />;
  const global = accuracy.find((a) => a.scope === "global");
  const byHour = accuracy.filter((a) => a.scope === "heure" && a.hour_of_day !== null);
  const scored = (global?.n_predictions ?? 0) >= MIN_PREDICTIONS;

  return (
    <>
      <Card title="Méthode et précision" subtitle="Évaluation sans fuite de données (backtest)">
        <p className={styles.prose}>
          La prévision part de la situation actuelle de chaque station et lui ajoute sa{" "}
          <strong>variation habituelle</strong> entre cette heure et la suivante (même type de
          jour). Pour la juger honnêtement, chaque jour passé est rejoué en ne laissant au modèle
          que les jours <em>précédents</em>, puis comparé à la méthode naïve « ce sera comme
          maintenant ». L&apos;erreur est l&apos;écart moyen, en vélos, avec la réalité.
        </p>
        {scored && global ? (
          <StatRow>
            <StatTile label="Erreur du modèle" value={`${fmtNumber(global.model_mae, 2)} vélo`} />
            <StatTile label="Erreur naïve" value={`${fmtNumber(global.naive_mae, 2)} vélo`} />
            <StatTile
              label="Gain"
              value={fmtPercent(global.improvement, 1)}
              detail={`${fmtNumber(global.n_predictions)} prévisions évaluées`}
            />
          </StatRow>
        ) : (
          <p className={styles.finding}>
            Pas encore assez d&apos;historique pour noter le modèle (
            {fmtNumber(global?.n_predictions ?? 0)} prévision(s) évaluable(s), il en faut{" "}
            {fmtNumber(MIN_PREDICTIONS)}) : il faut au moins deux journées du même type pour
            qu&apos;une station ait une « habitude ». En attendant, les prévisions valent la
            situation actuelle.
          </p>
        )}
      </Card>
      <Grid min={400}>
        {scored && byHour.length > 0 && (
          <Card title="Gain par heure de la journée" subtitle="Le modèle aide surtout aux heures de pointe">
            <LineChart
              caption="Erreur moyenne du modèle et de la méthode naïve selon l'heure"
              data={byHour}
              x="hour_of_day"
              series={[
                { key: "model_mae", label: "Modèle", color: "var(--series-1)" },
                { key: "naive_mae", label: "Naïf", color: "var(--series-2)" },
              ]}
              xFormat="hourOfDay"
              yFormat="dec2"
            />
          </Card>
        )}
        <Card title="Risque de station vide dans l'heure" subtitle="Prévision la plus basse en ce moment">
          {atRisk.length === 0 ? (
            <EmptyState>Aucune station n&apos;a encore d&apos;historique suffisant.</EmptyState>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Station</th>
                    <th scope="col">Maintenant</th>
                    <th scope="col">Dans 1 h</th>
                    <th scope="col">Vide d&apos;habitude</th>
                  </tr>
                </thead>
                <tbody>
                  {atRisk.map((s) => (
                    <tr key={s.station_number}>
                      <td>{s.station_name}</td>
                      <td className="tabular">{fmtNumber(s.available_bikes)}</td>
                      <td className="tabular">{fmtNumber(s.predicted_bikes_1h, 1)}</td>
                      <td className="tabular">
                        {s.usual_empty_probability_1h === null
                          ? "–"
                          : fmtPercent(s.usual_empty_probability_1h)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className={styles.prose}>
            Prévision de toutes les stations en JSON : <code>/api/velov/forecast</code>.
          </p>
        </Card>
      </Grid>
    </>
  );
}

async function TclDelays() {
  const rows = await getDelayByHour();
  if (!rows) return <Unavailable />;
  // la semaine d'abord ; en attendant d'en avoir, le samedi ou le dimanche observés
  const dayType = (["semaine", "samedi", "dimanche"] as const).find((d) =>
    rows.some((r) => r.day_type === d),
  );
  if (!dayType) {
    return <EmptyState>Pas encore de retards observés.</EmptyState>;
  }
  const weekday = rows.filter((r) => r.day_type === dayType);
  const dayLabel = dayType === "semaine" ? "en semaine" : `le ${dayType}`;
  // une ligne par heure, une colonne par mode (retard en minutes)
  const modes = [...new Set(weekday.map((r) => r.mode_label))].sort();
  const byHour = new Map<number, Record<string, number>>();
  for (const r of weekday) {
    const row = byHour.get(r.hour_of_day) ?? { hour_of_day: r.hour_of_day };
    row[r.mode_label] = r.avg_delay_s / 60;
    byHour.set(r.hour_of_day, row);
  }
  const data = [...byHour.values()].sort((a, b) => a.hour_of_day - b.hour_of_day);
  const total = weekday.reduce((s, r) => s + r.n_trips, 0);
  const worst = weekday
    .filter((r) => r.n_trips >= 30)
    .reduce<(typeof weekday)[number] | null>(
      (a, b) => (a === null || b.avg_delay_s > a.avg_delay_s ? b : a),
      null,
    );
  const colors = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

  return (
    <Card
      title={`Retard moyen ${dayLabel}, par heure`}
      subtitle={`${fmtNumber(total)} courses suivies sur 14 jours (GTFS-RT, tout le réseau)`}
    >
      <p className={styles.prose}>
        Retard <strong>absolu</strong> : heure de passage estimée moins l&apos;horaire théorique
        GTFS de la même course. Un test dbt vérifie à chaque run que le flux temps réel respecte
        bien cette définition (accord ≥ 95 % à la minute près).
      </p>
      <LineChart
        caption={`Retard moyen des courses TCL ${dayLabel} selon l'heure, par mode`}
        data={data}
        x="hour_of_day"
        series={modes.map((m, i) => ({ key: m, label: m, color: colors[i % colors.length] }))}
        xFormat="hourOfDay"
        yFormat="minutes"
        emptyText={`Une seule heure observée ${dayLabel} pour l'instant : la courbe apparaîtra avec les prochains relevés.`}
      />
      {worst && (
        <p className={styles.finding}>
          Heure la plus difficile : <strong>{worst.hour_of_day} h</strong> en {worst.mode_label.toLowerCase()}
          , avec {fmtNumber(worst.avg_delay_s / 60, 1)} min de retard moyen et{" "}
          {fmtPercent(worst.on_time_share)} de courses à l&apos;heure.
        </p>
      )}
    </Card>
  );
}

const MIN_AIR_HOURS = 24;

async function AirWeather() {
  const rows = await getAirVsWeather();
  if (!rows) return <Unavailable />;
  const wind = rows.filter((r) => r.factor === "vent");
  const rain = rows.filter((r) => r.factor === "pluie");
  const hours = wind.reduce((s, r) => s + r.n_hours, 0);
  if (hours < MIN_AIR_HOURS) {
    return (
      <EmptyState>
        Historique encore trop court ({fmtNumber(hours)} h de mesures croisées avec la météo, il
        en faut {MIN_AIR_HOURS}) : l&apos;analyse apparaîtra d&apos;elle-même.
      </EmptyState>
    );
  }
  // du plus calme au plus venteux, du plus sec au plus pluvieux (l'ordre de la base est arbitraire)
  const AIR_ORDER = ["calme", "modéré", "venteux", "sec", "bruine", "pluie"];
  const rank = (bucket: string) => {
    const i = AIR_ORDER.findIndex((b) => bucket.startsWith(b));
    return i === -1 ? AIR_ORDER.length : i;
  };
  const toRows = (list: AirWeatherEffect[]) =>
    [...list]
      .sort((a, b) => rank(a.bucket) - rank(b.bucket))
      .map((r) => ({ label: `${r.bucket} · ${fmtNumber(r.n_hours)} h`, values: { aqi: r.aqi_vs_same_hour } }));

  return (
    <>
      <Card title="Méthode">
        <p className={styles.prose}>
          Le dioxyde d&apos;azote suit le trafic (pics le matin et le soir), et le vent ne souffle
          pas pareil à toute heure. On compare donc chaque heure à la{" "}
          <strong>moyenne de la même heure de la journée</strong> : un écart négatif signifie un
          air plus propre que d&apos;habitude à cette heure-là.
        </p>
      </Card>
      <Grid min={380}>
        <Card title="Selon le vent" subtitle="Écart d'indice vs la même heure, toutes conditions">
          <BarChart
            caption="Écart de l'indice de qualité de l'air selon la force du vent"
            rows={toRows(wind)}
            series={[{ key: "aqi", label: "Écart d'indice", color: "var(--series-1)" }]}
            valueFormat="dec1"
            comparison
            signed
          />
        </Card>
        <Card title="Selon la pluie" subtitle="Écart d'indice vs la même heure, toutes conditions">
          <BarChart
            caption="Écart de l'indice de qualité de l'air selon les précipitations"
            rows={toRows(rain)}
            series={[{ key: "aqi", label: "Écart d'indice", color: "var(--series-2)" }]}
            valueFormat="dec1"
            comparison
            signed
          />
        </Card>
      </Grid>
    </>
  );
}

/** Tableau du bandeau : où en est chaque analyse (mesurée, ou en attente de données). */
async function AnalysesBoard() {
  const [effect, accuracy, delays, zones] = await Promise.all([
    getVelovWeatherEffect(),
    getForecastAccuracy(),
    getDelayByHour(),
    getNightlifeByZone(),
  ]);
  const rows: BoardRow[] = [];

  const worst = (delays ?? [])
    .filter((r) => r.day_type === "semaine" && r.n_trips >= 30)
    .reduce<NonNullable<typeof delays>[number] | null>(
      (a, b) => (a === null || b.avg_delay_s > a.avg_delay_s ? b : a),
      null,
    );
  if (worst) {
    rows.push({
      key: "retards",
      label: "Heure la plus difficile, TCL",
      value: `${worst.hour_of_day} h`,
      detail: `${worst.mode_label.toLowerCase()} : ${fmtNumber(worst.avg_delay_s / 60, 1)} min de retard moyen, ${fmtPercent(worst.on_time_share)} à l'heure`,
      state: { tone: "ok", label: "Mesuré" },
      href: "/analyses#retards-tcl",
    });
  }

  const rain = effect?.find((e) => e.precipitation_bucket === "pluie");
  const rainHours = rain?.n_hours ?? 0;
  rows.push({
    key: "pluie",
    label: "Effet de la pluie sur Vélo'v",
    value: rainHours >= MIN_HOURS && rain ? fmtSigned(rain.docked_share_delta_pts, 1) : `${rainHours}/${MIN_HOURS}`,
    unit: rainHours >= MIN_HOURS ? "points" : "heures de pluie",
    detail:
      rainHours >= MIN_HOURS
        ? "de vélos restés en station, à heure et jour égaux"
        : "il faut 12 heures de pluie observées pour conclure",
    state: rainHours >= MIN_HOURS ? { tone: "ok", label: "Mesuré" } : { tone: "off", label: "En attente" },
    href: "/analyses#pluie-velov",
  });

  const global = accuracy?.find((a) => a.scope === "global");
  const n = global?.n_predictions ?? 0;
  rows.push({
    key: "prevision",
    label: "Prévision Vélo'v à 1 h",
    value: n >= MIN_PREDICTIONS && global ? fmtNumber(global.model_mae, 2) : `${fmtNumber(n)}/${MIN_PREDICTIONS}`,
    unit: n >= MIN_PREDICTIONS ? "vélo d'erreur" : "prévisions",
    detail:
      n >= MIN_PREDICTIONS
        ? `contre ${fmtNumber(global?.naive_mae, 2)} pour la méthode naïve`
        : "backtest sans fuite : il faut deux journées du même type",
    state: n >= MIN_PREDICTIONS ? { tone: "ok", label: "Évalué" } : { tone: "off", label: "En attente" },
    href: "/analyses#prevision-velov",
  });

  const top = zones?.[0];
  if (top) {
    rows.push({
      key: "nuit",
      label: "Quartier le plus animé la nuit",
      value: top.zone_name,
      detail: `${fmtNumber(top.n_venues)} bars, pubs et boîtes de nuit (OpenStreetMap)`,
      state: { tone: "ok", label: "Recensé" },
      href: "/analyses#vie-nocturne",
    });
  }
  return <Board rows={rows} caption="État de chaque analyse" showTime={false} valueHead="Résultat" />;
}
