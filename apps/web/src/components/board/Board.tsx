import Link from "next/link";
import { fmtTime } from "@/lib/format";
import { Flap } from "./Flap";
import styles from "./board.module.css";

export type BoardState = { tone: "ok" | "late" | "off"; label: string };

/** En-têtes de colonnes (français par défaut ; la page /en les traduit). */
export type BoardHeads = { time: string; label: string; detail: string; state: string };

const FR_HEADS: BoardHeads = { time: "Relevé", label: "Donnée", detail: "Détail", state: "État" };

export type BoardRow = {
  key: string;
  /** heure du relevé (colonne « Relevé ») */
  time?: Date | string | null;
  label: React.ReactNode;
  /** valeur affichée en volets */
  value: string;
  /** unité ou complément, à droite des volets */
  unit?: string;
  detail?: React.ReactNode;
  state?: BoardState;
  href?: string;
};

/**
 * Tableau des départs : chaque donnée est une ligne avec son heure de relevé,
 * sa valeur (en volets) et son état. Posé dans le bandeau bleu (<Band>).
 */
export function Board({
  rows,
  caption,
  showTime = true,
  valueHead = "Valeur",
  heads = FR_HEADS,
}: {
  rows: BoardRow[];
  caption: string;
  showTime?: boolean;
  valueHead?: string;
  heads?: BoardHeads;
}) {
  // Pas de colonne vide : « État » n'apparaît que si une ligne en a un
  const showState = rows.some((r) => r.state);
  return (
    <table className={`${styles.board} ${showTime ? "" : styles.noTime}`}>
      <caption className="visually-hidden">{caption}</caption>
      <thead>
        <tr>
          {showTime && <th scope="col">{heads.time}</th>}
          <th scope="col">{heads.label}</th>
          <th scope="col">{valueHead}</th>
          <th scope="col">{heads.detail}</th>
          {showState && <th scope="col">{heads.state}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            {showTime && (
              <td className={styles.time}>
                {r.time ? (
                  <time dateTime={new Date(r.time).toISOString()}>{fmtTime(r.time)}</time>
                ) : r.time === null ? (
                  "––:––"
                ) : null}
              </td>
            )}
            <th scope="row" className={styles.label}>
              {r.href ? <Link href={r.href}>{r.label}</Link> : r.label}
            </th>
            <td className={styles.value}>
              <Flap value={r.value} />
              {r.unit && <span className={styles.unit}>{r.unit}</span>}
            </td>
            <td className={styles.detail}>{r.detail}</td>
            {showState && (
              <td className={styles.stateCell}>
                {r.state && <span className={`${styles.state} ${styles[r.state.tone]}`}>{r.state.label}</span>}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
