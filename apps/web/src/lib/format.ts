// Formatage français, fuseau de Lyon (le serveur tourne en UTC).
const TZ = "Europe/Paris";

const nf = (digits = 0) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export const fmtNumber = (value: number | null | undefined, digits = 0) => {
  if (value == null || Number.isNaN(value)) return "–";
  const rounded = Number(value.toFixed(digits));
  // jamais "-0" ; vrai signe moins typographique (U+2212) plutôt que le trait d'union
  return nf(digits).format(rounded === 0 ? 0 : rounded).replace(/^-/, "\u2212");
};

export const fmtCompact = (value: number) =>
  new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(value);

export const fmtPercent = (share: number | null | undefined, digits = 0) =>
  share == null ? "–" : `${nf(digits).format(share * 100).replace(/^-/, "\u2212")}\u00a0%`; // insécable : jamais « % » seul en début de ligne

export const fmtSigned = (value: number, digits = 1, unit = "") =>
  `${value > 0 ? "+" : value < 0 ? "−" : "±"}${nf(digits).format(Math.abs(value))}${unit}`;

const euroLitre = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

/**
 * Prix à la pompe : toujours au dixième de centime (3 décimales), comme sur les
 * totems des stations, pour que "1,920 €" s'aligne sur "1,999 €". Unité séparée par
 * une espace insécable ; `unit = null` rend le nombre seul (tableau du bandeau).
 */
export const fmtEuroLitre = (
  value: number | null | undefined,
  unit: "€" | "€/L" | null = "€",
) => {
  if (value == null || !Number.isFinite(value)) return "–";
  const rounded = Number(value.toFixed(3));
  const n = euroLitre.format(rounded === 0 ? 0 : rounded); // jamais "-0,000"
  return unit ? `${n} ${unit}` : n;
};

export const fmtBytes = (bytes: number | null | undefined) => {
  if (bytes == null) return "–";
  const units = ["o", "Ko", "Mo", "Go"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${nf(i === 0 ? 0 : 1).format(value)}\u00a0${units[i]}`;
};

const dtf = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, ...options });

export const fmtTime = (d: Date | string | null | undefined) =>
  d ? dtf({ hour: "2-digit", minute: "2-digit" }).format(new Date(d)) : "–";

export const fmtHour = (d: Date | string) => dtf({ hour: "2-digit" }).format(new Date(d)); // "19 h"

export const fmtDay = (d: Date | string) =>
  dtf({ weekday: "short", day: "numeric" }).format(new Date(d));

export const fmtDate = (d: Date | string) =>
  dtf({ day: "numeric", month: "short" }).format(new Date(d));

export const fmtDateTime = (d: Date | string | null | undefined) =>
  d
    ? dtf({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(
        new Date(d),
      )
    : "–";

/** "il y a 3 min" — à n'utiliser que côté client, après montage (dépend de l'heure). */
export function fmtAgo(d: Date | string | null | undefined, now: number) {
  if (!d) return "jamais";
  const seconds = Math.max(0, Math.round((now - new Date(d).getTime()) / 1000));
  if (seconds < 60) return "à l'instant";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

/**
 * Formats nommés : les pages (composants serveur) ne peuvent pas passer de
 * fonctions aux graphiques (composants client), seulement des données.
 */
export type FormatKind =
  | "int"
  | "dec1"
  | "dec2"
  | "celsius"
  | "mm"
  | "percent"
  | "pts"
  | "date"
  | "day"
  | "hour"
  | "datetime"
  | "hourOfDay"
  | "serviceHour"
  | "minutes";

export function formatter(kind: FormatKind): (v: number) => string {
  switch (kind) {
    case "int":
      return (v) => fmtNumber(v, 0);
    case "dec1":
      return (v) => fmtNumber(v, 1);
    case "dec2":
      return (v) => fmtNumber(v, 2);
    case "celsius":
      return (v) => `${fmtNumber(v, 1)} °C`;
    case "mm":
      return (v) => `${fmtNumber(v, 1)} mm`;
    case "percent":
      return (v) => fmtPercent(v, 0);
    case "pts":
      return (v) => fmtSigned(v, 1, " pt");
    case "date":
      return (v) => fmtDate(new Date(v));
    case "day":
      return (v) => fmtDay(new Date(v));
    case "hour":
      return (v) => fmtHour(new Date(v));
    case "datetime":
      return (v) => fmtDateTime(new Date(v));
    case "hourOfDay":
      return (v) => `${v} h`;
    case "serviceHour":
      // heures de service GTFS : 25 = 1 h du matin (même journée de service)
      return (v) => `${v % 24} h${v >= 24 ? " (nuit)" : ""}`;
    case "minutes":
      return (v) => `${fmtNumber(v, 1)} min`;
  }
}
