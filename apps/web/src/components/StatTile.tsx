import styles from "./StatTile.module.css";

export function StatTile({
  label,
  value,
  detail,
  hero = false,
}: {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  hero?: boolean;
}) {
  return (
    <div className={styles.tile}>
      <p className={styles.label}>{label}</p>
      <p className={hero ? styles.hero : styles.value}>{value}</p>
      {detail && <p className={styles.detail}>{detail}</p>}
    </div>
  );
}

export function StatRow({ children }: { children: React.ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}

/** Pastille de statut : couleur + libellé, jamais la couleur seule. */
export function StatusDot({
  tone,
  children,
}: {
  tone: "good" | "warning" | "serious" | "critical" | "neutral";
  children: React.ReactNode;
}) {
  return (
    <span className={styles.status}>
      <span className={`${styles.dot} ${styles[tone]}`} aria-hidden="true" />
      {children}
    </span>
  );
}
