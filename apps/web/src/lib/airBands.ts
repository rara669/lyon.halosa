/**
 * Classes de l'indice européen de qualité de l'air (EAQI, Agence européenne pour
 * l'environnement) et « couleur du jour » de la tour de l'air.
 *
 * Les seuils reprennent exactement la macro dbt `aqi_label` (pipelines/dbt/macros/helpers.sql) :
 * le libellé affiché et la couleur ne peuvent pas diverger de ce que la base calcule.
 * Couleurs : palette officielle de l'EAQI.
 */

export type AqiBand = {
  key: string;
  label: string;
  /** borne haute incluse ; Infinity pour la dernière classe */
  max: number;
  range: string;
  color: string;
  meaning: string;
};

export const AQI_BANDS: readonly AqiBand[] = [
  {
    key: "bon",
    label: "Bon",
    max: 20,
    range: "0–20",
    color: "#50f0e6",
    meaning: "Air de bonne qualité : aucune précaution, les activités en plein air sont à profiter.",
  },
  {
    key: "moyen",
    label: "Moyen",
    max: 40,
    range: "20–40",
    color: "#50ccaa",
    meaning: "Air correct : rien à changer pour la plupart des gens.",
  },
  {
    key: "dégradé",
    label: "Dégradé",
    max: 60,
    range: "40–60",
    color: "#f0e641",
    meaning:
      "Les personnes sensibles (asthme, maladies cardiaques ou respiratoires) peuvent réduire les efforts intenses dehors.",
  },
  {
    key: "mauvais",
    label: "Mauvais",
    max: 80,
    range: "60–80",
    color: "#ff5050",
    meaning: "Gêne possible pour tous ; les personnes sensibles limitent les efforts en extérieur.",
  },
  {
    key: "très mauvais",
    label: "Très mauvais",
    max: 100,
    range: "80–100",
    color: "#960032",
    meaning: "Réduire les efforts physiques dehors ; les personnes sensibles les évitent.",
  },
  {
    key: "extrêmement mauvais",
    label: "Extrêmement mauvais",
    max: Infinity,
    range: "plus de 100",
    color: "#7d2181",
    meaning: "Éviter les activités physiques en extérieur.",
  },
];

/** Index de la classe d'un indice (mêmes bornes que la macro dbt `aqi_label`). */
export function aqiBandIndex(aqi: number): number {
  const i = AQI_BANDS.findIndex((b) => aqi <= b.max);
  return i === -1 ? AQI_BANDS.length - 1 : i;
}

export type AirDay = {
  /** AAAA-MM-JJ, heure de Lyon */
  day: string;
  /** « samedi 12 décembre » */
  label: string;
  /** indice de l'heure la plus polluée : il fixe la couleur du jour */
  max: number;
  mean: number;
  hours: number;
  band: number;
};

const dayKeyFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dayLabelFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  weekday: "long",
  day: "numeric",
  month: "long",
});

/**
 * Regroupe les relevés horaires par jour (heure de Lyon). La couleur du jour est celle de
 * l'heure la plus polluée, comme un indice journalier : une journée n'est « bonne » que si
 * elle l'a été du début à la fin.
 */
export function dailyAirColours(rows: { observed_at: Date | string; european_aqi: number | null }[]): AirDay[] {
  const byDay = new Map<string, { at: Date; values: number[] }>();
  for (const r of rows) {
    if (r.european_aqi == null || !Number.isFinite(r.european_aqi)) continue;
    const at = new Date(r.observed_at);
    const key = dayKeyFmt.format(at);
    const entry = byDay.get(key) ?? { at, values: [] };
    entry.values.push(r.european_aqi);
    byDay.set(key, entry);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([day, { at, values }]) => {
      const max = Math.max(...values);
      return {
        day,
        label: dayLabelFmt.format(at),
        max,
        mean: values.reduce((s, v) => s + v, 0) / values.length,
        hours: values.length,
        band: aqiBandIndex(max),
      };
    });
}
