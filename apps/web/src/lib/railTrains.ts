// Position estimée des rames de métro / funiculaire, recalculée chaque seconde.
//
// Le pipeline fournit, pour chaque course, des couples (heure de passage,
// fraction du tracé) calculés par PostGIS (st_linelocatepoint). Ici on
// interpole la fraction dans le temps, puis on la convertit en point du tracé.
// Les fractions PostGIS sont mesurées en distance plane sur les coordonnées
// lon/lat : on mesure le tracé de la même façon pour retomber au même endroit.

import type { RailTrace, RailTrain } from "@/lib/queries";

export type PreparedTrace = { coords: [number, number][]; cumulative: number[]; total: number };

export function prepareTrace(trace: RailTrace): PreparedTrace {
  const coords = trace.coordinates;
  const cumulative = [0];
  for (let i = 1; i < coords.length; i++) {
    const [x1, y1] = coords[i - 1];
    const [x2, y2] = coords[i];
    cumulative.push(cumulative[i - 1] + Math.hypot(x2 - x1, y2 - y1));
  }
  return { coords, cumulative, total: cumulative[cumulative.length - 1] };
}

/** Point [lat, lon] situé à la fraction `f` (0 → 1) de la longueur du tracé. */
export function pointAt(trace: PreparedTrace, f: number): [number, number] {
  const target = Math.min(Math.max(f, 0), 1) * trace.total;
  const { coords, cumulative } = trace;
  let lo = 0;
  let hi = cumulative.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cumulative[mid] <= target) lo = mid;
    else hi = mid;
  }
  const span = cumulative[hi] - cumulative[lo];
  const k = span > 0 ? (target - cumulative[lo]) / span : 0;
  const lon = coords[lo][0] + (coords[hi][0] - coords[lo][0]) * k;
  const lat = coords[lo][1] + (coords[hi][1] - coords[lo][1]) * k;
  return [lat, lon];
}

export type TrainPosition = {
  train: RailTrain;
  latLng: [number, number];
  nextStop: string;
  /** Rame à quai (à moins de 20 s d'un arrêt horaire). */
  atStop: boolean;
};

/** Position de la rame à l'instant `nowMs`, ou null si elle ne circule pas. */
export function trainPosition(
  train: RailTrain,
  trace: PreparedTrace | undefined,
  nowMs: number,
): TrainPosition | null {
  const s = train.schedule;
  if (!trace || s.length < 2) return null;
  const t = nowMs / 1000 - train.service_day_epoch;
  if (t < s[0][0] || t > s[s.length - 1][0]) return null;
  let i = 0;
  while (i < s.length - 2 && s[i + 1][0] <= t) i++;
  const [t0, f0] = s[i];
  const [t1, f1, stop1] = s[i + 1];
  const k = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
  return {
    train,
    latLng: pointAt(trace, f0 + (f1 - f0) * k),
    nextStop: stop1,
    atStop: t - t0 < 20 || t1 - t < 20,
  };
}
