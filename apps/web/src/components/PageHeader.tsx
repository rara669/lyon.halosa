import styles from "./PageHeader.module.css";

export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <header className={styles.header}>
      <p className={styles.eyebrow}>{eyebrow}</p>
      <h1 className={styles.title}>{title}</h1>
      {children && <div className={styles.lede}>{children}</div>}
    </header>
  );
}

export function PageBody({ children }: { children: React.ReactNode }) {
  return <div className={styles.body}>{children}</div>;
}

export function Grid({
  children,
  min = 320,
}: {
  children: React.ReactNode;
  /** largeur minimale d'une colonne (px) avant passage à la ligne */
  min?: number;
}) {
  return (
    <div className={styles.grid} style={{ "--col-min": `${min}px` } as React.CSSProperties}>
      {children}
    </div>
  );
}
