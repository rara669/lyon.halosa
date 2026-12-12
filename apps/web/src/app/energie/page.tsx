import type { Metadata } from "next";
import { Suspense } from "react";
import { Board, type BoardRow } from "@/components/board/Board";
import { Card, CardSkeleton, EmptyState, Unavailable } from "@/components/Card";
import { BarChart } from "@/components/charts/BarChart";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { LineChart } from "@/components/charts/LineChart";
import { Grid, PageBody, PageHeader, Section } from "@/components/PageHeader";
import { StatTile } from "@/components/StatTile";
import {
  getBrentDaily,
  getBrentLatest,
  getFuelCheapest,
  getFuelSummary,
  getFuelVsBrent,
  getPassthrough,
  getPowerByHour,
  getPowerDaily,
  getPowerLive,
  getPowerRecent,
  FUEL_CODES,
  type BrentLatest,
  type FuelCode,
  type FuelStation,
  type FuelSummary,
  type FuelVsBrent,
  type Passthrough,
  type PowerLive,
} from "@/lib/energy";
import {
  fmtDate,
  fmtDateTime,
  fmtEuroLitre,
  fmtNumber,
  fmtPercent,
  fmtSigned,
  fmtTime,
} from "@/lib/format";
import styles from "./energie.module.css";

export const metadata: Metadata = { title: "Énergie à Lyon" };

/** Au-delà, la mesure RTE est en retard (elle arrive d'habitude 15 à 60 min après). */
const POWER_LATE_MINUTES = 90;
/** Le flux carburants est relevé toutes les 30 min. */
const FUEL_LATE_MINUTES = 75;
/** Taux de TVA sur les carburants en France métropolitaine. */
const VAT_RATE = 0.2;
const PASSTHROUGH_MIN_WEEKS = 12;

// Typographie française : espace insécable avant « : », dans « » et entre un nombre et
// son unité ; espace fine insécable avant ; ? ! (en JSX : &nbsp; et &#8239;).
const NBSP = "\u00a0";
const NNBSP = "\u202f";

const fmtMW = (v: number | null | undefined) => `${fmtNumber(v)}${NBSP}MW`;

/** Nombre à décimales fixes (cotations, coefficients) : "0,50" et non "0,5". */
function fmtFixed(value: number | null | undefined, digits: number) {
  if (value == null || !Number.isFinite(value)) return "–";
  const rounded = Number(value.toFixed(digits));
  return new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(rounded === 0 ? 0 : rounded);
}

/**
 * Au moins `min` valeurs renseignées dans l'une des séries : sinon un graphique
 * n'afficherait que ses axes, et c'est l'état vide qu'il faut montrer.
 */
function hasSeries<T>(rows: T[], keys: (keyof T)[], min = 2) {
  return keys.some((k) => rows.filter((r) => r[k] != null).length >= min);
}

const fuelOrder = (code: FuelCode) => FUEL_CODES.indexOf(code);

export default function EnergyPage() {
  return (
    <>
      <PageHeader
        title="L'énergie à Lyon"
        board={
          <Suspense fallback={null}>
            <EnergyBoard />
          </Suspense>
        }
      >
        <p>
          D&apos;où vient l&apos;électricité de la région lyonnaise, quart d&apos;heure par quart
          d&apos;heure, et ce que coûte le plein dans la Métropole face au prix mondial du pétrole.
          Sources ouvertes&nbsp;: <strong>RTE</strong> (éCO2mix), le flux officiel des{" "}
          <strong>prix des carburants</strong>, l&apos;<strong>EIA</strong> pour le Brent et la{" "}
          <strong>BCE</strong> pour le taux de change.
        </p>
      </PageHeader>
      <PageBody>
        <Section
          id="electricite"
          title="L'électricité de la région, en direct"
          lede={`Auvergne-Rhône-Alpes${NBSP}: les centrales nucléaires du Bugey, de Saint-Alban, de Cruas et du Tricastin, les barrages du Rhône et des Alpes. Mesures RTE au quart d'heure.`}
        >
          <Suspense fallback={<CardSkeleton title="Chargement…" />}>
            <PowerSection />
          </Suspense>
        </Section>

        <Section
          id="carburants"
          title="Le plein à Lyon face au pétrole brut"
          lede={`Prix déclarés par les stations-service de la Métropole, relevés toutes les 30${NBSP}minutes. Chaque prix garde l'heure à laquelle la station l'a mis à jour${NBSP}: au-delà de 7${NBSP}jours sans mise à jour, il est considéré comme périmé et écarté.`}
        >
          <Suspense fallback={<CardSkeleton title="Chargement…" />}>
            <FuelSection />
          </Suspense>
        </Section>

        <Section
          id="transmission"
          title={`Quand le brut bouge, la pompe suit-elle${NNBSP}?`}
          lede={`Variations d'une semaine sur l'autre du prix médian à Lyon et du Brent en euros par litre, avec un décalage de 0 à 3${NBSP}semaines.`}
        >
          <Suspense fallback={<CardSkeleton title="Chargement…" />}>
            <PassthroughSection />
          </Suspense>
        </Section>

        <Section id="pourquoi" title="Pourquoi ça compte">
          <WhyItMatters />
        </Section>
      </PageBody>
    </>
  );
}

// ── Tableau du bandeau ──────────────────────────────────────────────────────
async function EnergyBoard() {
  const [power, fuels, brent] = await Promise.all([
    getPowerLive(),
    getFuelSummary(),
    getBrentLatest(),
  ]);
  if (!power || !fuels || !brent) return null; // base injoignable : les sections le disent
  const rows: BoardRow[] = [...powerRows(power[0]), ...fuelRows(fuels), brentRow(brent[0])];
  return <Board caption="Énergie à Lyon : dernières mesures" rows={rows} />;
}

function powerRows(p: PowerLive | undefined): BoardRow[] {
  if (!p) {
    return [
      {
        key: "mix",
        time: null,
        label: "Mix électrique régional",
        value: "––",
        detail: "Aucune mesure RTE collectée pour l'instant",
        state: { tone: "off", label: "En attente" },
      },
    ];
  }
  const fresh = p.data_age_minutes <= POWER_LATE_MINUTES;
  const share = (mw: number | null) => (p.production_mw > 0 ? (mw ?? 0) / p.production_mw : null);
  const exporting = (p.exchanges_mw ?? 0) < 0;
  return [
    {
      key: "consommation",
      time: p.measured_at,
      label: "Consommation régionale",
      value: fmtNumber(p.consumption_mw),
      unit: "MW",
      detail: `Auvergne-Rhône-Alpes · production ${fmtMW(p.production_mw)}`,
      state: fresh ? { tone: "ok", label: "À jour" } : { tone: "late", label: "En retard" },
      href: "#electricite",
    },
    {
      key: "bas-carbone",
      time: p.measured_at,
      label: "Part bas carbone",
      value: fmtPercent(p.low_carbon_share),
      unit: "de la production",
      detail: `nucléaire ${fmtPercent(share(p.nuclear_mw))} · renouvelables ${fmtPercent(p.renewable_share)}`,
      state:
        (p.low_carbon_share ?? 0) >= 0.9
          ? { tone: "ok", label: "Bas carbone" }
          : { tone: "late", label: "Thermique élevé" },
    },
    {
      key: "co2",
      time: p.measured_at,
      label: "Intensité carbone",
      value: fmtNumber(p.estimated_co2_g_per_kwh),
      unit: "g CO₂/kWh",
      detail: `estimation régionale · France${NBSP}: ${fmtNumber(p.national_co2_g_per_kwh)}${NBSP}g CO₂/kWh (RTE)`,
      state:
        p.estimated_co2_g_per_kwh === null
          ? { tone: "off", label: "En attente" }
          : p.estimated_co2_g_per_kwh <= 100
            ? { tone: "ok", label: "Faible" }
            : { tone: "late", label: "Élevée" },
    },
    {
      key: "echanges",
      time: p.measured_at,
      label: "Échanges avec les voisins",
      value: fmtNumber(Math.abs(p.exchanges_mw ?? 0)),
      unit: "MW",
      detail: exporting
        ? "la région produit plus qu'elle ne consomme"
        : "la région consomme plus qu'elle ne produit",
      state: { tone: "ok", label: exporting ? "Exporte" : "Importe" },
    },
  ];
}

function fuelRows(fuels: FuelSummary[]): BoardRow[] {
  const wanted: [string, string][] = [
    ["gazole", "Gazole"],
    ["e10", "SP95-E10"],
  ];
  return wanted.map(([code, label]) => {
    const f = fuels.find((x) => x.fuel_code === code);
    if (!f || f.median_eur_l === null) {
      return {
        key: code,
        time: f?.refreshed_at ?? null,
        label: `${label} · prix médian`,
        value: "––",
        detail: "Pas encore de prix à jour dans la Métropole",
        state: { tone: "off", label: "En attente" },
      };
    }
    return {
      key: code,
      time: f.refreshed_at,
      label: `${label} · prix médian`,
      value: fmtEuroLitre(f.median_eur_l, null),
      unit: "€/L",
      detail: `${fmtNumber(f.n_stations)}${NBSP}stations · la moins chère ${fmtEuroLitre(f.min_eur_l)}`,
      state:
        f.age_minutes <= FUEL_LATE_MINUTES
          ? { tone: "ok", label: "À jour" }
          : { tone: "late", label: "En retard" },
      href: "#carburants",
    };
  });
}

function brentRow(b: BrentLatest | undefined): BoardRow {
  if (!b) {
    return {
      key: "brent",
      time: null,
      label: "Pétrole brut (Brent)",
      value: "––",
      detail: "Pas encore de cotation collectée",
      state: { tone: "off", label: "En attente" },
    };
  }
  const change =
    b.usd_per_bbl_30d_ago && b.usd_per_bbl_30d_ago > 0
      ? b.usd_per_bbl / b.usd_per_bbl_30d_ago - 1
      : null;
  return {
    key: "brent",
    time: b.loaded_at,
    label: "Pétrole brut (Brent)",
    value: fmtFixed(b.usd_per_bbl, 2),
    unit: "$/baril",
    detail: `cotation du ${fmtDate(b.price_date)} · ${fmtEuroLitre(b.eur_per_litre, "€/L")} de brut`,
    state:
      change === null
        ? { tone: "off", label: "En attente" }
        : Math.abs(change) < 0.02
          ? { tone: "ok", label: `Stable sur 30${NBSP}j` }
          : change > 0
            ? { tone: "late", label: `${fmtSigned(change * 100, 0, `${NBSP}%`)} sur 30${NBSP}j` }
            : { tone: "ok", label: `${fmtSigned(change * 100, 0, `${NBSP}%`)} sur 30${NBSP}j` },
  };
}

// ── Électricité ─────────────────────────────────────────────────────────────
async function PowerSection() {
  const [live, recent, byHour, daily] = await Promise.all([
    getPowerLive(),
    getPowerRecent(48),
    getPowerByHour(),
    getPowerDaily(30),
  ]);
  if (!live || !recent || !byHour || !daily) return <Unavailable />;
  const p = live[0];
  if (!p && recent.length === 0) {
    return (
      <EmptyState>
        Aucune mesure RTE collectée pour l&apos;instant&nbsp;: la collecte passe toutes les
        15&nbsp;minutes, puis dbt historise le mix chaque heure.
      </EmptyState>
    );
  }

  const mixRows = p
    ? [
        { label: "Nucléaire", value: p.nuclear_mw },
        { label: "Hydraulique", value: p.hydro_mw },
        { label: "Solaire", value: p.solar_mw },
        { label: "Thermique", value: p.thermal_mw },
        { label: "Éolien", value: p.wind_mw },
        { label: "Bioénergies", value: p.bioenergy_mw },
      ]
        .filter((r): r is { label: string; value: number } => r.value !== null)
        .sort((a, b) => b.value - a.value)
        .map((r) => ({ label: r.label, values: { mw: r.value } }))
    : [];
  const completeDays = daily.filter((d) => d.is_complete);
  const hourRows = byHour.filter((h) => h.avg_renewable_share !== null);
  const pending = <EmptyState>L&apos;historique se construit&nbsp;: dbt historise le mix chaque heure.</EmptyState>;

  return (
    <Grid min={420}>
      {p && (
        <Card
          title="Le mix en ce moment"
          subtitle={`Production par filière à ${fmtTime(p.measured_at)} (MW)`}
        >
          {mixRows.length === 0 ? (
            <EmptyState>RTE n&apos;a pas encore détaillé ce quart d&apos;heure par filière.</EmptyState>
          ) : (
            <BarChart
              caption="Production électrique régionale par filière, dernier quart d'heure (MW)"
              rows={mixRows}
              series={[{ key: "mw", label: "MW", color: "var(--series-1)" }]}
              valueFormat="int"
            />
          )}
          <p className={styles.note}>
            La région produit {fmtMW(p.production_mw)} pour {fmtMW(p.consumption_mw)}{" "}
            consommés&nbsp;:{" "}
            {(p.exchanges_mw ?? 0) < 0
              ? `elle envoie ${fmtMW(-(p.exchanges_mw ?? 0))} aux régions voisines.`
              : `elle reçoit ${fmtMW(p.exchanges_mw ?? 0)} des régions voisines.`}
          </p>
        </Card>
      )}

      <Card
        title="Consommation et production, 48 h"
        subtitle="MW au quart d'heure · l'écart est échangé avec les régions voisines"
      >
        {!hasSeries(recent, ["consumption_mw", "production_mw"]) ? (
          pending
        ) : (
          <LineChart
            caption="Consommation et production électriques régionales sur 48 heures (MW)"
            data={recent}
            x="measured_at"
            series={[
              { key: "consumption_mw", label: "Consommation", color: "var(--series-1)" },
              { key: "production_mw", label: "Production", color: "var(--series-2)" },
            ]}
            xFormat="hour"
            tooltipXFormat="datetime"
            yFormat="int"
          />
        )}
      </Card>

      <Card
        title="Les filières qui bougent"
        subtitle="Hydraulique, solaire et thermique sur 48 h (MW) · le nucléaire reste presque plat"
      >
        {!hasSeries(recent, ["hydro_mw", "solar_mw", "thermal_mw"]) ? (
          pending
        ) : (
          <LineChart
            caption="Production hydraulique, solaire et thermique de la région sur 48 heures (MW)"
            data={recent}
            x="measured_at"
            series={[
              { key: "hydro_mw", label: "Hydraulique", color: "var(--series-2)" },
              { key: "solar_mw", label: "Solaire", color: "var(--series-3)" },
              { key: "thermal_mw", label: "Thermique", color: "var(--series-1)" },
            ]}
            xFormat="hour"
            tooltipXFormat="datetime"
            yFormat="int"
          />
        )}
      </Card>

      <Card
        title="Intensité carbone, 48 h"
        subtitle="g CO₂/kWh produit · région (estimation) et France (taux RTE)"
      >
        {!hasSeries(recent, ["estimated_co2_g_per_kwh", "national_co2_g_per_kwh"]) ? (
          pending
        ) : (
          <LineChart
            caption="Intensité carbone de l'électricité produite, région et France, sur 48 heures (g CO₂/kWh)"
            data={recent}
            x="measured_at"
            series={[
              { key: "estimated_co2_g_per_kwh", label: "Région (estimation)", color: "var(--series-1)" },
              { key: "national_co2_g_per_kwh", label: "France (RTE)", color: "var(--series-2)" },
            ]}
            xFormat="hour"
            tooltipXFormat="datetime"
            yFormat="int"
          />
        )}
        <p className={styles.note}>
          RTE ne publie pas de taux de CO₂ régional. Estimation&nbsp;: le facteur d&apos;émission
          national des centrales à combustible (gaz, charbon, fioul, bioénergies), déduit du taux
          officiel, appliqué au thermique et aux bioénergies de la région.
        </p>
      </Card>

      <Card title="Part renouvelable selon l'heure" subtitle={hourProfileSubtitle(hourRows)}>
        {hourRows.length < 12 ? (
          <EmptyState>Pas encore assez de mesures pour un profil horaire.</EmptyState>
        ) : (
          <ColumnChart
            caption="Part renouvelable moyenne de la production régionale par heure de la journée"
            data={hourRows.map((h) => ({
              // même écriture que les axes horaires des courbes ("05 h")
              label: `${String(h.hour_of_day).padStart(2, "0")}${NNBSP}h`,
              value: h.avg_renewable_share ?? 0,
            }))}
            valueLabel="Part renouvelable"
            valueFormat="percent"
          />
        )}
        <p className={styles.note}>
          Hydraulique, solaire, éolien et bioénergies. Le solaire culmine à midi&#8239;; les
          barrages produisent surtout aux heures de forte demande, matin et soir.
        </p>
      </Card>

      <Card title="Jour par jour" subtitle="Parts bas carbone et renouvelable de la production, journées complètes">
        {!hasSeries(completeDays, ["low_carbon_share", "renewable_share"]) ? (
          <EmptyState>
            {completeDays.length === 0
              ? "Aucune journée complète pour l'instant."
              : `Une seule journée complète pour l'instant${NBSP}: la courbe apparaîtra demain.`}
          </EmptyState>
        ) : (
          <LineChart
            caption="Parts bas carbone et renouvelable de la production régionale, jour par jour"
            data={completeDays}
            x="day"
            series={[
              { key: "low_carbon_share", label: "Bas carbone", color: "var(--series-1)" },
              { key: "renewable_share", label: "Renouvelable", color: "var(--series-2)" },
            ]}
            xFormat="date"
            yFormat="percent"
            yDomain={[0, 1]}
          />
        )}
      </Card>
    </Grid>
  );
}

/**
 * Le mart (mart_power_low_carbon_by_hour) fait, pour chaque heure de la journée (heure de
 * Paris), la moyenne de tous les quarts d'heure mesurés à cette heure-là depuis 30 jours ;
 * n_days compte les jours où cette heure a été mesurée. Tant que l'historique a moins de
 * 30 jours, les heures du premier et du dernier jour (partiels) en ont un de moins.
 */
function hourProfileSubtitle(rows: { n_days: number }[]) {
  if (rows.length === 0) return "Moyenne de chaque heure de la journée, sur les 30 derniers jours au plus";
  const lo = Math.min(...rows.map((h) => h.n_days));
  const hi = Math.max(...rows.map((h) => h.n_days));
  const days =
    lo === hi
      ? `${fmtNumber(hi)}${NBSP}jour${hi > 1 ? "s" : ""}`
      : `${fmtNumber(lo)} à ${fmtNumber(hi)}${NBSP}jours`;
  return `Moyenne des relevés au quart d'heure de chaque heure de la journée, sur ${days} de mesures (les 30 derniers jours au plus)`;
}

// ── Carburants ──────────────────────────────────────────────────────────────
async function FuelSection() {
  const [summary, cheapest, vsBrent, brentDaily] = await Promise.all([
    getFuelSummary(),
    getFuelCheapest(3),
    getFuelVsBrent(120),
    getBrentDaily(365),
  ]);
  if (!summary || !cheapest || !vsBrent || !brentDaily) return <Unavailable />;

  return (
    <Grid min={420}>
      <Card title="Prix médians maintenant" subtitle="Stations de la Métropole aux prix à jour (moins de 7 jours)">
        {summary.length === 0 ? (
          <EmptyState>
            Aucun prix collecté pour l&apos;instant&nbsp;: le flux est relevé toutes les
            30&nbsp;minutes.
          </EmptyState>
        ) : (
          <FuelSummaryTable summary={summary} />
        )}
      </Card>

      <Card
        title="Les moins chères en ce moment"
        subtitle="La station la moins chère de chaque carburant, avec l'heure de son dernier prix"
      >
        {cheapest.length === 0 ? (
          <EmptyState>Aucun prix à jour pour l&apos;instant.</EmptyState>
        ) : (
          <CheapestTable stations={cheapest} />
        )}
      </Card>

      <Card
        className={styles.wide}
        title={`Que paie-t-on dans un litre${NNBSP}?`}
        subtitle="Prix médian du jour à Lyon, décomposé"
      >
        <PriceBreakdown vsBrent={vsBrent} />
      </Card>

      <Card title="Pompe et pétrole brut" subtitle="Prix médian à Lyon et Brent converti en €/L, jour par jour">
        <PumpVsCrude vsBrent={vsBrent} />
      </Card>

      <Card title="Le Brent sur un an" subtitle="$/baril (cotation EIA, jours ouvrés)">
        {!hasSeries(brentDaily, ["usd_per_bbl"]) ? (
          <EmptyState>
            Pas encore de cotation collectée&nbsp;: le Brent est relevé chaque jour.
          </EmptyState>
        ) : (
          <LineChart
            caption="Prix du Brent daté sur douze mois ($/baril)"
            data={brentDaily}
            x="price_date"
            series={[{ key: "usd_per_bbl", label: "Brent ($/baril)", color: "var(--series-1)" }]}
            xFormat="date"
            yFormat="int"
            area
          />
        )}
      </Card>
    </Grid>
  );
}

/** Sur un conteneur étroit, les colonnes secondaires passent sous le nom du carburant. */
function FuelSummaryTable({ summary }: { summary: FuelSummary[] }) {
  return (
    <>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className="visually-hidden">Prix à la pompe dans la Métropole de Lyon, par carburant</caption>
          <thead>
            <tr>
              <th scope="col">Carburant</th>
              <th scope="col" className={styles.wideOnly}>Stations</th>
              <th scope="col">Médiane</th>
              <th scope="col">Moins chère</th>
              <th scope="col">Plus chère</th>
              <th scope="col" className={styles.wideOnly}>Prix périmés</th>
            </tr>
          </thead>
          <tbody>
            {summary.map((f) => (
              <tr key={f.fuel_code}>
                <th scope="row">
                  {f.fuel_label}
                  <span className={`${styles.sub} ${styles.narrowOnly}`}>
                    {fmtNumber(f.n_stations)}&nbsp;station{f.n_stations > 1 ? "s" : ""}
                    {f.n_stale > 0 && ` · ${fmtNumber(f.n_stale)}${NBSP}périmé${f.n_stale > 1 ? "s" : ""}`}
                  </span>
                </th>
                <td className={`tabular ${styles.wideOnly}`}>{fmtNumber(f.n_stations)}</td>
                <td className="tabular">{fmtEuroLitre(f.median_eur_l)}</td>
                <td className="tabular">{fmtEuroLitre(f.min_eur_l)}</td>
                <td className="tabular">{fmtEuroLitre(f.max_eur_l)}</td>
                <td className={`tabular ${styles.wideOnly}`}>{fmtNumber(f.n_stale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>
        Prix en euros par litre. Relevé du flux&nbsp;: {fmtDateTime(summary[0].refreshed_at)}. Un
        prix périmé (station muette depuis plus de 7&nbsp;jours) est compté à part et exclu des
        médianes.
      </p>
    </>
  );
}

/**
 * La moins chère de chaque carburant (autant de lignes que le tableau des médianes,
 * pour que les deux colonnes s'équilibrent), puis les suivantes dans un <details>.
 */
function CheapestTable({ stations }: { stations: FuelStation[] }) {
  const byFuel = new Map<FuelCode, FuelStation[]>();
  for (const s of stations) byFuel.set(s.fuel_code, [...(byFuel.get(s.fuel_code) ?? []), s]);
  const groups = [...byFuel.values()].sort((a, b) => fuelOrder(a[0].fuel_code) - fuelOrder(b[0].fuel_code));
  const perFuel = Math.max(...groups.map((g) => g.length));

  return (
    <>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className="visually-hidden">Station la moins chère de la Métropole, par carburant</caption>
          <StationHead />
          <tbody>
            {groups.map((g) => (
              <StationRow key={g[0].fuel_code} station={g[0]} fuelCell={<th scope="row">{g[0].fuel_label}</th>} />
            ))}
          </tbody>
        </table>
      </div>
      {perFuel > 1 && (
        <details className={styles.more}>
          <summary>
            Les {fmtNumber(perFuel)} moins chères par carburant ({fmtNumber(stations.length)}{" "}
            stations)
          </summary>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className="visually-hidden">
                Les {perFuel} stations les moins chères de la Métropole, par carburant
              </caption>
              <StationHead />
              {groups.map((g) => (
                <tbody key={g[0].fuel_code} className={styles.group}>
                  {g.map((s, i) => (
                    <StationRow
                      key={s.station_id}
                      station={s}
                      fuelCell={
                        i === 0 ? (
                          <th scope="rowgroup" rowSpan={g.length}>
                            {s.fuel_label}
                          </th>
                        ) : null
                      }
                    />
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </details>
      )}
    </>
  );
}

function StationHead() {
  return (
    <thead>
      <tr>
        <th scope="col">Carburant</th>
        <th scope="col" className={styles.left}>
          Station
        </th>
        <th scope="col">Prix</th>
        <th scope="col" className={styles.wideOnly}>
          Mis à jour
        </th>
      </tr>
    </thead>
  );
}

/** L'heure du prix est propre à chaque station : en colonne, ou sous l'adresse si c'est étroit. */
function StationRow({ station: s, fuelCell }: { station: FuelStation; fuelCell: React.ReactNode }) {
  const updated = (
    <time dateTime={new Date(s.price_updated_at).toISOString()}>{fmtDateTime(s.price_updated_at)}</time>
  );
  return (
    <tr>
      {fuelCell}
      <td className={styles.station}>
        {[s.address, s.city].filter(Boolean).join(", ")}
        <span className={`${styles.sub} ${styles.narrowOnly}`}>
          {updated} · {ageLabel(s.price_age_hours)}
        </span>
      </td>
      <td className="tabular">{fmtEuroLitre(s.price_eur_l)}</td>
      <td className={`tabular ${styles.wideOnly}`}>
        {updated}
        <span className={styles.age}>{ageLabel(s.price_age_hours)}</span>
      </td>
    </tr>
  );
}

const ageLabel = (hours: number) =>
  hours < 1
    ? "il y a moins d'une heure"
    : hours < 48
      ? `il y a ${fmtNumber(hours)}${NBSP}h`
      : `il y a ${fmtNumber(hours / 24)}${NBSP}j`;

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Décomposition au dixième de centime. Le reste est calculé sur les parts ARRONDIES :
 * brut + TVA + reste retombe exactement sur le prix affiché, et l'écart pompe − brut
 * vaut exactement TVA + reste.
 */
function decompose(r: FuelVsBrent) {
  const total = round3(r.lyon_median_eur_l);
  const crude = round3(r.brent_eur_per_litre ?? 0);
  const vat = round3((total * VAT_RATE) / (1 + VAT_RATE));
  return { total, crude, vat, rest: round3(total - crude - vat), spread: round3(total - crude) };
}

/** Décomposition du prix du jour : brut, TVA (calculée), et le reste. */
function PriceBreakdown({ vsBrent }: { vsBrent: FuelVsBrent[] }) {
  const lastDate = vsBrent.reduce<number | null>(
    (max, r) => Math.max(max ?? 0, +new Date(r.price_date)),
    null,
  );
  const today = vsBrent
    .filter(
      (r) => lastDate !== null && +new Date(r.price_date) === lastDate && r.brent_eur_per_litre !== null,
    )
    .sort((a, b) => fuelOrder(a.fuel_code) - fuelOrder(b.fuel_code));
  if (today.length === 0) {
    return (
      <EmptyState>
        Il faut à la fois un prix à la pompe et une cotation du Brent récente&nbsp;: la
        décomposition apparaîtra dès que les deux auront été collectés.
      </EmptyState>
    );
  }
  const main = today.find((r) => r.fuel_code === "gazole") ?? today[0];
  const d = decompose(main);
  return (
    <>
      <div className={styles.breakdown}>
        <StatTile
          hero
          label={`${main.fuel_label} à Lyon`}
          value={fmtEuroLitre(d.total)}
          detail={`le litre, médiane de ${fmtNumber(main.n_stations)}${NBSP}stations`}
        />
        <StatTile
          label="dont pétrole brut"
          value={fmtEuroLitre(d.crude)}
          detail={`${fmtPercent(d.total > 0 ? d.crude / d.total : null)} du prix · Brent du ${main.brent_date ? fmtDate(main.brent_date) : "–"}`}
        />
        <StatTile label={`dont TVA (20${NBSP}%)`} value={fmtEuroLitre(d.vat)} detail="un sixième du prix payé" />
        <StatTile
          label="dont le reste"
          value={fmtEuroLitre(d.rest)}
          detail="TICPE, raffinage, transport, distribution, marges"
        />
      </div>
      <p className={styles.sum}>
        <span className="visually-hidden">Total&nbsp;: </span>
        {fmtEuroLitre(d.crude)} de brut + {fmtEuroLitre(d.vat)} de TVA + {fmtEuroLitre(d.rest)} de
        reste = <strong>{fmtEuroLitre(d.total)}</strong> le litre de {main.fuel_label.toLowerCase()}
      </p>
      <div className={styles.breakdownBody}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className="visually-hidden">
              Décomposition du prix médian du jour par carburant, en euros par litre
            </caption>
            <thead>
              <tr>
                <th scope="col">Carburant</th>
                <th scope="col">Prix médian</th>
                <th scope="col">Brut</th>
                <th scope="col">TVA</th>
                <th scope="col">Reste</th>
                <th scope="col" className={styles.wideOnly}>
                  Écart pompe − brut
                </th>
              </tr>
            </thead>
            <tbody>
              {today.map((r) => {
                const x = decompose(r);
                return (
                  <tr key={r.fuel_code}>
                    <th scope="row">{r.fuel_label}</th>
                    <td className="tabular">{fmtEuroLitre(x.total)}</td>
                    <td className="tabular">{fmtEuroLitre(x.crude)}</td>
                    <td className="tabular">{fmtEuroLitre(x.vat)}</td>
                    <td className="tabular">{fmtEuroLitre(x.rest)}</td>
                    <td className={`tabular ${styles.wideOnly}`}>{fmtEuroLitre(x.spread)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Prix en euros par litre, au dixième de centime. Le brut est le prix d&apos;un litre de
          Brent avant raffinage (1&nbsp;baril = 159&nbsp;litres), au taux de change BCE. La TVA
          est calculée ici (20&nbsp;% du prix hors TVA)&#8239;; «&nbsp;le reste&nbsp;» regroupe la
          taxe intérieure sur les produits énergétiques (TICPE), le raffinage, le transport, la
          distribution et les marges. L&apos;écart pompe − brut est la somme de la TVA et du
          reste.
        </p>
      </div>
    </>
  );
}

function PumpVsCrude({ vsBrent }: { vsBrent: FuelVsBrent[] }) {
  // une ligne par jour : gazole, SP95-E10 et brut (identique pour tous les carburants)
  const byDay = new Map<number, { price_date: Date; gazole?: number; e10?: number; brent?: number }>();
  for (const r of vsBrent) {
    const key = +new Date(r.price_date);
    const row = byDay.get(key) ?? { price_date: r.price_date };
    if (r.fuel_code === "gazole") row.gazole = r.lyon_median_eur_l;
    if (r.fuel_code === "e10") row.e10 = r.lyon_median_eur_l;
    if (r.brent_eur_per_litre !== null) row.brent = r.brent_eur_per_litre;
    byDay.set(key, row);
  }
  const rows = [...byDay.values()].sort((a, b) => +new Date(a.price_date) - +new Date(b.price_date));
  if (!hasSeries(rows, ["gazole", "e10"])) {
    return (
      <EmptyState label="Historique en cours">
        {rows.length === 0
          ? "Pas encore de prix à la pompe collecté."
          : `Les prix à la pompe sont historisés depuis le ${fmtDate(rows[0].price_date)}${NBSP}: la comparaison jour par jour apparaîtra dès demain.`}
      </EmptyState>
    );
  }
  return (
    <LineChart
      caption="Prix médian du gazole et du SP95-E10 à Lyon, et Brent converti en euros par litre"
      data={rows}
      x="price_date"
      series={[
        { key: "gazole", label: "Gazole (Lyon)", color: "var(--series-1)" },
        { key: "e10", label: "SP95-E10 (Lyon)", color: "var(--series-3)" },
        { key: "brent", label: "Brent (€/L)", color: "var(--series-2)" },
      ]}
      xFormat="date"
      yFormat="dec2"
    />
  );
}

// ── Transmission ────────────────────────────────────────────────────────────
async function PassthroughSection() {
  const rows = await getPassthrough();
  if (!rows) return <Unavailable />;
  const usable = rows.filter((r) => r.has_enough_history);
  const weeks = Math.max(0, ...rows.map((r) => r.n_weeks));

  return (
    <Grid min={420}>
      <Card title="Méthode">
        <p className={styles.prose}>
          On calcule chaque semaine le prix médian à la pompe à Lyon et le Brent en euros par
          litre, puis leur variation d&apos;une semaine sur l&apos;autre. La{" "}
          <strong>corrélation</strong> dit si les deux bougent ensemble&#8239;; la{" "}
          <strong>transmission</strong> (pente de la régression) dit de combien de centimes la
          pompe bouge quand le brut bouge d&apos;un centime. Le décalage de 0 à 3&nbsp;semaines
          mesure le temps de réaction des stations.
        </p>
        <p className={styles.prose}>
          On compare enfin les semaines de hausse et de baisse du brut&nbsp;: si la pompe
          répercute plus vite les hausses que les baisses, c&apos;est l&apos;effet «&nbsp;fusée et
          plume&nbsp;» (<em>rockets and feathers</em>) étudié par les économistes de l&apos;énergie.
        </p>
      </Card>

      <Card title="Transmission du brut à la pompe" subtitle="Variations hebdomadaires, décalage de 0 à 3 semaines">
        {usable.length === 0 ? (
          <EmptyState label="Pas encore assez d'historique">
            L&apos;analyse demande au moins {PASSTHROUGH_MIN_WEEKS}&nbsp;variations hebdomadaires de
            prix à la pompe&#8239;;{" "}
            {weeks === 0 ? "aucune n'est encore disponible" : `${fmtNumber(weeks)} pour l'instant`}.
            Les prix sont historisés à chaque relevé&nbsp;: elle se remplira d&apos;elle-même,
            semaine après semaine.
          </EmptyState>
        ) : (
          <PassthroughTable rows={usable} />
        )}
      </Card>
    </Grid>
  );
}

function PassthroughTable({ rows }: { rows: Passthrough[] }) {
  const best = [...rows]
    .filter((r) => r.fuel_code === "gazole" && r.correlation !== null)
    .sort((a, b) => (b.correlation ?? 0) - (a.correlation ?? 0))[0];
  return (
    <>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className="visually-hidden">Transmission des variations du Brent aux prix à la pompe</caption>
          <thead>
            <tr>
              <th scope="col">Carburant</th>
              <th scope="col">Décalage</th>
              <th scope="col">Semaines</th>
              <th scope="col">Corrélation</th>
              <th scope="col">Transmission</th>
              <th scope="col">Hausses</th>
              <th scope="col">Baisses</th>
            </tr>
          </thead>
          <tbody>
            {[...rows]
              .sort((a, b) => fuelOrder(a.fuel_code) - fuelOrder(b.fuel_code) || a.lag_weeks - b.lag_weeks)
              .map((r) => (
                <tr key={`${r.fuel_code}-${r.lag_weeks}`}>
                  <th scope="row">{r.fuel_label}</th>
                  <td className="tabular">{r.lag_weeks === 0 ? "même semaine" : `${r.lag_weeks}${NBSP}sem.`}</td>
                  <td className="tabular">{fmtNumber(r.n_weeks)}</td>
                  <td className="tabular">{fmtFixed(r.correlation, 2)}</td>
                  <td className="tabular">{fmtFixed(r.pass_through, 2)}</td>
                  <td className="tabular">
                    {r.has_enough_for_asymmetry ? fmtFixed(r.pass_through_up, 2) : "–"}
                  </td>
                  <td className="tabular">
                    {r.has_enough_for_asymmetry ? fmtFixed(r.pass_through_down, 2) : "–"}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {best && (
        <p className={styles.finding}>
          Gazole&nbsp;: les variations du brut se retrouvent le mieux à la pompe{" "}
          {best.lag_weeks === 0
            ? "la même semaine"
            : `${best.lag_weeks}${NBSP}semaine${best.lag_weeks > 1 ? "s" : ""} plus tard`}{" "}
          (corrélation {fmtFixed(best.correlation, 2)}, sur {fmtNumber(best.n_weeks)}&nbsp;semaines).
          {best.has_enough_for_asymmetry && best.pass_through_up !== null && best.pass_through_down !== null
            ? ` Transmission ${fmtFixed(best.pass_through_up, 2)} en hausse contre ${fmtFixed(best.pass_through_down, 2)} en baisse.`
            : " Pas encore assez de hausses et de baisses pour juger d'une asymétrie."}
        </p>
      )}
      <p className={styles.note}>
        Transmission de 1,20 ≈ répercussion intégrale&nbsp;: un centime de brut en plus, plus
        20&nbsp;% de TVA, donne 1,2&nbsp;centime à la pompe. «&nbsp;–&nbsp;»&nbsp;: pas assez de
        semaines de hausse et de baisse.
      </p>
    </>
  );
}

// ── Pourquoi ça compte ──────────────────────────────────────────────────────
function WhyItMatters() {
  return (
    <Grid min={420}>
      <Card title="L'électricité">
        <p className={styles.prose}>
          Auvergne-Rhône-Alpes produit nettement plus d&apos;électricité qu&apos;elle n&apos;en
          consomme et exporte le surplus vers ses voisines (le solde est sur le tableau
          ci-dessus). Ce courant est presque entièrement bas carbone, nucléaire et
          hydraulique&nbsp;: une recharge de voiture ou un chauffage électrique à Lyon émet peu
          de CO₂, à toute heure.
        </p>
        <p className={styles.prose}>
          Le mix varie pourtant d&apos;un quart d&apos;heure à l&apos;autre&nbsp;: les barrages
          suivent la demande, le solaire suit le soleil, et les centrales thermiques comblent les
          pointes. C&apos;est cette part qui fait bouger l&apos;intensité carbone.
        </p>
      </Card>
      <Card title="Les carburants">
        <p className={styles.prose}>
          Le pétrole se négocie en dollars sur un marché mondial&#8239;; le prix à la pompe se
          paie en euros à Lyon. Entre les deux, le litre de brut ne pèse qu&apos;une part
          minoritaire du prix payé (voir la décomposition ci-dessus)&nbsp;: l&apos;essentiel de
          l&apos;écart, ce sont des taxes. La taxe intérieure sur la consommation des produits
          énergétiques (TICPE) est un montant <strong>fixe par litre</strong>, et la TVA de
          20&nbsp;% s&apos;applique au prix taxe comprise.
        </p>
        <p className={styles.prose}>
          Conséquence&nbsp;: quand le Brent bondit de 10&nbsp;%, le plein augmente beaucoup moins,
          en pourcentage, car la part fixe ne bouge pas. Le taux de change compte aussi&nbsp;: un
          euro qui faiblit face au dollar renchérit le plein, même à Brent constant.
        </p>
      </Card>
    </Grid>
  );
}
