import styles from "./Card.module.css";

type CardProps = {
  title: string;
  subtitle?: React.ReactNode;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
};

export function Card({ title, subtitle, aside, className, children }: CardProps) {
  return (
    <section className={`${styles.card} ${className ?? ""}`}>
      <header className={styles.head}>
        <div>
          <h2 className={styles.title}>{title}</h2>
          {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        </div>
        {aside && <div className={styles.aside}>{aside}</div>}
      </header>
      {children}
    </section>
  );
}

/** État vide ou en attente : affiché franchement, jamais caché. */
export function EmptyState({
  children,
  label = "En attente",
}: {
  children: React.ReactNode;
  /** mot d'état, en capitales comme sur le tableau */
  label?: string;
}) {
  return (
    <div className={styles.empty}>
      <p className={styles.emptyState}>{label}</p>
      <div>{children}</div>
    </div>
  );
}

export function Unavailable() {
  return (
    <EmptyState label="Indisponible">
      Données momentanément indisponibles : la base ne répond pas. Réessayez dans un instant.
    </EmptyState>
  );
}

export function CardSkeleton({ title }: { title: string }) {
  return (
    <section className={styles.card} aria-busy="true">
      <header className={styles.head}>
        <h2 className={styles.title}>{title}</h2>
      </header>
      <div className={styles.skeleton} />
    </section>
  );
}
