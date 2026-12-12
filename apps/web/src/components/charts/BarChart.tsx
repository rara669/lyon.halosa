"use client";

import { useState } from "react";
import { formatter, type FormatKind } from "@/lib/format";
import { EmptyState } from "@/components/Card";
import { DataTable, Legend, TooltipRows, type Series } from "./ChartParts";
import { signedLabel } from "./scale";
import styles from "./charts.module.css";

type Row = { label: string; values: Record<string, number> };


/**
 * Barres horizontales : une série (éventuellement signée, ex. un écart) ou
 * plusieurs séries empilées (segments séparés par 2 px de surface).
 */
export function BarChart({
  caption,
  rows,
  series,
  valueFormat: valueKind,
  totalFormat: totalKind,
  signed = false,
  comparison = false,
}: {
  caption: string;
  rows: Row[];
  series: Series[];
  valueFormat: FormatKind;
  totalFormat?: FormatKind;
  signed?: boolean;
  /** graphique de comparaison : avec une seule catégorie, on explique au lieu d'une barre seule */
  comparison?: boolean;
}) {
  const [active, setActive] = useState<number | null>(null);
  if (comparison && rows.length < 2) {
    return (
      <EmptyState>
        {rows.length === 0
          ? "Pas encore de relevé pour cette comparaison."
          : `Une seule condition observée pour l'instant : ${rows[0].label}. La comparaison apparaîtra dès que d'autres conditions auront été relevées.`}
      </EmptyState>
    );
  }
  // Écart signé : toujours un signe, et le vrai signe moins (−) plutôt que le trait d'union
  const withSign = (f: (v: number) => string) =>
    signed ? (v: number) => signedLabel(v, f(v)) : f;
  const valueFormat = withSign(formatter(valueKind));
  const totalFormat = withSign(formatter(totalKind ?? valueKind));
  const totals = rows.map((r) => series.reduce((sum, s) => sum + (r.values[s.key] ?? 0), 0));
  const maxAbs = Math.max(1e-9, ...totals.map((t) => Math.abs(t)));
  // en mode signé, la ligne de base est au centre
  const zero = signed ? 50 : 0;
  const span = signed ? 50 : 100;

  return (
    <figure className={styles.figure}>
      <Legend series={series} shape="rect" />
      <ul className={styles.bars} aria-label={caption}>
        {rows.map((row, i) => {
          const total = totals[i];
          const widthPct = (Math.abs(total) / maxAbs) * span * 0.86; // place pour l'étiquette
          const negative = total < 0;
          const left = negative ? zero - widthPct : zero;
          return (
            <li
              key={row.label}
              className={styles.barRow}
              tabIndex={0}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              aria-label={`${row.label} : ${totalFormat(total)}`}
            >
              <span className={styles.barLabel}>{row.label}</span>
              <span className={styles.barTrack}>
                {signed && <span className={styles.zeroLine} style={{ left: `${zero}%` }} />}
                <span
                  className={`${styles.barStack} ${negative ? styles.negative : ""}`}
                  style={{ left: `${left}%`, width: `${widthPct}%` }}
                >
                  {series.map((s) => {
                    const v = Math.abs(row.values[s.key] ?? 0);
                    if (v === 0) return null;
                    return (
                      <span
                        key={s.key}
                        className={styles.segment}
                        style={{ flexGrow: v, background: s.color }}
                      />
                    );
                  })}
                </span>
                <span
                  className={`${styles.barValue} tabular`}
                  style={
                    negative
                      ? { right: `${100 - left}%`, paddingRight: 6 }
                      : { left: `${left + widthPct}%`, paddingLeft: 6 }
                  }
                >
                  {totalFormat(total)}
                </span>
                {active === i && series.length > 1 && (
                  <span className={styles.barTip} role="status">
                    <TooltipRows
                      title={row.label}
                      rows={series.map((s) => ({
                        key: s.key,
                        color: s.color,
                        label: s.label,
                        value: valueFormat(row.values[s.key] ?? 0),
                      }))}
                    />
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <DataTable
        caption={caption}
        columns={["", ...series.map((s) => s.label), ...(series.length > 1 ? ["Total"] : [])]}
        rows={rows.map((r, i) => [
          r.label,
          ...series.map((s) => valueFormat(r.values[s.key] ?? 0)),
          ...(series.length > 1 ? [totalFormat(totals[i])] : []),
        ])}
      />
    </figure>
  );
}
