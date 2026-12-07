import Link from "next/link";
import styles from "./RangeFilter.module.css";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Lit ?jours=N en le limitant aux valeurs proposées. */
export async function readDays(searchParams: SearchParams, allowed: number[], fallback: number) {
  const raw = (await searchParams).jours;
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return allowed.includes(value) ? value : fallback;
}

const label = (days: number) =>
  days === 1 ? "24 h" : days === 365 ? "1 an" : `${days} jours`;

/** Filtre de période : une ligne, au-dessus de tout ce qu'il pilote. */
export function RangeFilter({
  basePath,
  options,
  current,
}: {
  basePath: string;
  options: number[];
  current: number;
}) {
  return (
    <nav className={styles.filter} aria-label="Période affichée">
      <span className={styles.label}>Période</span>
      {options.map((days) => (
        <Link
          key={days}
          href={`${basePath}?jours=${days}`}
          className={styles.option}
          aria-current={days === current ? "true" : undefined}
          scroll={false}
        >
          {days === current && <span aria-hidden="true">✓ </span>}
          {label(days)}
        </Link>
      ))}
    </nav>
  );
}
