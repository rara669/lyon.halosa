import styles from "./charts.module.css";

export type Series = {
  key: string;
  label: string;
  /** variable CSS, ex. "var(--series-1)" */
  color: string;
};

export function Legend({ series, shape }: { series: Series[]; shape: "line" | "rect" }) {
  if (series.length < 2) return null; // une seule série : le titre suffit
  return (
    <ul className={styles.legend}>
      {series.map((s) => (
        <li key={s.key}>
          <span
            className={shape === "line" ? styles.keyLine : styles.keyRect}
            style={{ background: s.color }}
            aria-hidden="true"
          />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

/** Vue tableau : chaque valeur reste accessible sans survol ni couleur. */
export function DataTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  rows: (string | number)[][];
}) {
  return (
    <details className={styles.table}>
      <summary>Voir les données ({rows.length} lignes)</summary>
      <div className={styles.tableScroll}>
        <table>
          <caption className="visually-hidden">{caption}</caption>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} className={j > 0 ? "tabular" : undefined}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function TooltipRows({
  title,
  rows,
}: {
  title: string;
  rows: { key: string; color?: string; label: string; value: string }[];
}) {
  return (
    <>
      <p className={styles.tipTitle}>{title}</p>
      {rows.map((r) => (
        <p key={r.key} className={styles.tipRow}>
          {r.color && (
            <span className={styles.tipKey} style={{ background: r.color }} aria-hidden="true" />
          )}
          <strong>{r.value}</strong>
          <span>{r.label}</span>
        </p>
      ))}
    </>
  );
}
