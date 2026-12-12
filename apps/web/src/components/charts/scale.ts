/** Graduations "rondes" (1, 2, 5 × 10ⁿ) couvrant [min, max]. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    min = min - 1;
    max = max + 1;
  }
  const rawStep = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / magnitude;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * magnitude;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
  return ticks;
}

export function linear(domain: [number, number], range: [number, number]) {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (v: number) => r0 + (v - d0) * k;
}

export function extent(values: number[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return lo === Infinity ? [0, 1] : [lo, hi];
}

/** Indices répartis régulièrement pour les étiquettes d'un axe horizontal. */
export function spreadIndices(n: number, maxLabels: number): number[] {
  if (n <= 0) return [];
  if (n <= maxLabels) return Array.from({ length: n }, (_, i) => i);
  const step = (n - 1) / (maxLabels - 1);
  return Array.from({ length: maxLabels }, (_, i) => Math.round(i * step));
}

/**
 * Valeur de graphique → nombre : dates (objet ou ISO) en millisecondes,
 * chaînes numériques en nombre, le reste en null. Le test numérique passe
 * avant Date.parse, qui lit "12" comme… le 1er décembre 2001.
 */
export const toNumber = (v: unknown): number | null => {
  if (v == null) return null;
  if (v instanceof Date) return v.getTime();
  if (typeof v === "string") {
    if (v.trim() === "") return null;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

/**
 * Nombre d'abscisses traçables : x lisible et au moins une série renseignée.
 * En dessous de 2, une courbe n'est qu'un axe vide avec une graduation.
 */
export function countPlotted(data: Record<string, unknown>[], x: string, keys: string[]): number {
  return data.filter((d) => toNumber(d[x]) !== null && keys.some((k) => toNumber(d[k]) !== null))
    .length;
}

/** « 2,9 » → « +2,9 », « -8,9 » → « −8,9 » (un format déjà signé est laissé tel quel). */
export function signedLabel(value: number, text: string): string {
  if (/^[+−±]/.test(text)) return text;
  if (text.startsWith("-")) return `−${text.slice(1)}`;
  return value > 0 ? `+${text}` : text;
}
