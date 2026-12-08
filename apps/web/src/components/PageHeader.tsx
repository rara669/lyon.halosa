import styles from "./PageHeader.module.css";

/**
 * En-tête de page : prolonge le bandeau bleu de la navigation. Le tableau de la
 * page (<Board>) s'y pose via `board`.
 */
export function PageHeader({
  title,
  children,
  board,
}: {
  title: string;
  /** chapeau : une ou deux phrases */
  children?: React.ReactNode;
  board?: React.ReactNode;
}) {
  return (
    <header className={styles.band}>
      <div className={styles.inner}>
        <h1 className={styles.title}>{title}</h1>
        {children && <div className={styles.lede}>{children}</div>}
        {board && <div className={styles.board}>{board}</div>}
      </div>
    </header>
  );
}

/** Bandeau bleu seul, pour un tableau rendu ailleurs (composant client). */
export function Band({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.bandOnly}>
      <div className={styles.innerOnly}>{children}</div>
    </div>
  );
}

export function PageBody({ children }: { children: React.ReactNode }) {
  return <div className={styles.body}>{children}</div>;
}

/** Grande section d'une page : titre de quai, chapeau, puis contenu. */
export function Section({
  id,
  title,
  lede,
  children,
}: {
  id?: string;
  title: string;
  lede?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.section} id={id} aria-labelledby={id ? `${id}-titre` : undefined}>
      <div className={styles.sectionHead}>
        <h2 id={id ? `${id}-titre` : undefined} className={styles.sectionTitle}>
          {title}
        </h2>
        {lede && <p className={styles.sectionLede}>{lede}</p>}
      </div>
      {children}
    </section>
  );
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
