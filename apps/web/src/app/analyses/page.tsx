import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { BarChart } from "@/components/charts/BarChart";
import { LineChart } from "@/components/charts/LineChart";
import { NightlifeMap } from "@/components/map/LazyMaps";
import { Grid, PageBody, PageHeader } from "@/components/PageHeader";
import { fmtNumber, fmtSigned } from "@/lib/format";
import {
  getDisruptionsVsWeather,
  getNightlifeByZone,
  getNightlifeVenues,
  getVelovHourlyProfile,
  getVelovWeatherEffect,
  type DisruptionWeather,
} from "@/lib/queries";
import styles from "./analyses.module.css";

export const metadata: Metadata = { title: "Analyses" };

const MIN_HOURS = 12; // en dessous, l'échantillon est trop faible pour conclure

export default function AnalysesPage() {
  return (
    <>
      <PageHeader eyebrow="Analyses" title="Croiser les sources pour comprendre la ville">
        <p>
          C&apos;est là que l&apos;historique prend son sens : chaque analyse est un modèle dbt
          testé (<code>mart_*</code>), recalculé toutes les heures à partir des faits historisés.
        </p>
      </PageHeader>
      <PageBody>
        <section className={styles.section} aria-labelledby="velov-meteo">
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
              <strong>{fmtSigned(rain.docked_share_delta_pts, 1, " point")}</strong> par rapport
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
          {profileRows.length > 0 ? (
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
            />
          ) : (
            <EmptyState>Le profil apparaîtra après quelques heures de collecte.</EmptyState>
          )}
        </Card>
      </Grid>
    </>
  );
}

async function TclWeather() {
  const rows = await getDisruptionsVsWeather();
  if (!rows) return <Unavailable />;
  if (rows.length === 0) {
    return (
      <EmptyState>
        L&apos;analyse est prête (<code>mart_disruptions_vs_weather</code>) et attend les données
        TCL temps réel : elles arrivent dès que les identifiants data.grandlyon.com sont configurés.
      </EmptyState>
    );
  }
  const precip = rows.filter((r) => r.dimension === "précipitations");
  const temp = rows.filter((r) => r.dimension === "température");
  const order = ["sec", "bruine", "pluie", "< 0 °C", "0–10 °C", "10–20 °C", "20–30 °C", "≥ 30 °C"];
  const sort = (a: { bucket: string }, b: { bucket: string }) =>
    order.indexOf(a.bucket) - order.indexOf(b.bucket);
  const toRows = (list: DisruptionWeather[]) =>
    [...list].sort(sort).map((r) => ({
      label: `${r.bucket} (${fmtNumber(r.n_hours)} h)`,
      values: { alerts: r.avg_active_alerts },
    }));

  return (
    <Grid min={400}>
      <Card title="Selon la pluie" subtitle="Alertes actives en moyenne, par heure">
        <BarChart
          caption="Alertes TCL actives selon les précipitations"
          rows={toRows(precip)}
          series={[{ key: "alerts", label: "Alertes actives", color: "var(--series-1)" }]}
          valueFormat="dec1"
        />
      </Card>
      <Card title="Selon la température" subtitle="Alertes actives en moyenne, par heure">
        <BarChart
          caption="Alertes TCL actives selon la température"
          rows={toRows(temp)}
          series={[{ key: "alerts", label: "Alertes actives", color: "var(--series-1)" }]}
          valueFormat="dec1"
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
