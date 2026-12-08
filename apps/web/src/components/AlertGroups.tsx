import Link from "next/link";
import { EmptyState } from "@/components/Card";
import { LineBadge } from "@/components/LineBadge";
import { fmtDay, fmtTime } from "@/lib/format";
import type { TclAlert } from "@/lib/queries";
import styles from "./AlertGroups.module.css";

/**
 * Perturbations regroupées par motif : « Mouvement social » sur 40 lignes est
 * une seule entrée avec 40 pastilles, pas 40 lignes de liste.
 */
export function AlertGroups({
  alerts,
  limit = 6,
  badgeLimit = 14,
  moreHref,
  emptyText = "Aucune perturbation ponctuelle signalée sur le réseau.",
}: {
  alerts: TclAlert[];
  limit?: number;
  badgeLimit?: number;
  moreHref?: string;
  emptyText?: string;
}) {
  if (alerts.length === 0) return <EmptyState label="Trafic normal">{emptyText}</EmptyState>;

  const byTitle = new Map<string, TclAlert[]>();
  for (const a of alerts) {
    const key = a.title ?? a.alert_type ?? "Perturbation";
    byTitle.set(key, [...(byTitle.get(key) ?? []), a]);
  }
  const groups = [...byTitle.entries()].sort((a, b) => b[1].length - a[1].length);

  return (
    <ul className={styles.groups}>
      {groups.slice(0, limit).map(([title, list]) => {
        const ends = list
          .map((a) => a.ends_at)
          .filter((d): d is Date => d != null)
          .map((d) => new Date(d).getTime())
          .sort((a, b) => a - b)
          .at(-1);
        return (
          <li key={title}>
            <p className={styles.title}>
              {title}
              <span className={styles.count}>
                {list.length} ligne{list.length > 1 ? "s" : ""}
              </span>
            </p>
            <p className={styles.badges}>
              {list.slice(0, badgeLimit).map((a) => (
                <LineBadge key={a.alert_key} code={a.line_code ?? "arrêt"} color={a.color_hex} />
              ))}
              {list.length > badgeLimit && <span className={styles.more}>+{list.length - badgeLimit}</span>}
            </p>
            {ends && (
              <p className={styles.muted}>
                jusqu&apos;à {fmtDay(new Date(ends))} {fmtTime(new Date(ends))}
              </p>
            )}
          </li>
        );
      })}
      {groups.length > limit && (
        <li className={styles.muted}>
          + {groups.length - limit} autres motifs
          {moreHref && (
            <>
              {" · "}
              <Link href={moreHref}>tout voir</Link>
            </>
          )}
        </li>
      )}
    </ul>
  );
}
