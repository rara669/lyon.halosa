"use client";

import { useState } from "react";
import { formatter, type FormatKind } from "@/lib/format";
import { DataTable, TooltipRows } from "./ChartParts";
import { linear, niceTicks, spreadIndices } from "./scale";
import { useWidth } from "./useWidth";
import styles from "./charts.module.css";

type Column = { label: string; value: number };

const M = { top: 12, right: 8, bottom: 26, left: 44 };

/** Colonnes d'une seule série (ex. cumul de pluie par jour). */
export function ColumnChart({
  caption,
  data,
  valueLabel,
  valueFormat: valueKind,
  height = 200,
  color = "var(--series-1)",
}: {
  caption: string;
  data: Column[];
  valueLabel: string;
  valueFormat: FormatKind;
  height?: number;
  color?: string;
}) {
  const [ref, measured] = useWidth<HTMLDivElement>();
  const width = measured ?? 0;
  const [active, setActive] = useState<number | null>(null);
  const valueFormat = formatter(valueKind);

  const innerW = width - M.left - M.right;
  const innerH = height - M.top - M.bottom;
  const max = Math.max(0, ...data.map((d) => d.value));
  const ticks = niceTicks(0, max || 1, 4);
  const sy = linear([0, ticks[ticks.length - 1]], [innerH, 0]);
  const band = data.length ? innerW / data.length : innerW;
  const barW = Math.max(1, Math.min(24, band - 2)); // ≤ 24 px, 2 px d'air entre colonnes
  const r = barW >= 8 ? 4 : 0;
  const labelIdx = spreadIndices(data.length, Math.max(2, Math.floor(innerW / 80)));

  const columnPath = (x: number, y: number, h: number) => {
    if (h <= 0) return "";
    const rr = Math.min(r, h);
    // extrémité arrondie côté donnée, carrée sur la ligne de base
    return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + barW - rr}Q${x + barW},${y} ${x + barW},${y + rr}V${y + h}Z`;
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? data.length) - 1));
    else if (e.key === "ArrowRight") setActive((a) => Math.min(data.length - 1, (a ?? -1) + 1));
    else return;
    e.preventDefault();
  };

  const activeCol = active !== null ? data[active] : null;
  const tipLeft = active !== null ? M.left + active * band + band / 2 : 0;

  return (
    <figure className={styles.figure}>
      <div
        ref={ref}
        className={styles.plot}
        style={{ minHeight: height }}
        tabIndex={0}
        role="img"
        aria-label={`${caption}. Flèches gauche/droite pour parcourir les valeurs.`}
        onKeyDown={onKey}
        onFocus={() => setActive(data.length - 1)}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const i = Math.floor((e.clientX - rect.left - M.left) / band);
          setActive(i >= 0 && i < data.length ? i : null);
        }}
      >
        {measured !== null && (
        <svg width={width} height={height} aria-hidden="true">
          <g transform={`translate(${M.left},${M.top})`}>
            {ticks.map((t) => (
              <g key={t} transform={`translate(0,${sy(t)})`}>
                <line x2={innerW} className={t === 0 ? styles.baseline : styles.grid} />
                <text x={-8} dy="0.32em" textAnchor="end" className={styles.tick}>
                  {valueFormat(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = i * band + (band - barW) / 2;
              const y = sy(d.value);
              return (
                <path
                  key={i}
                  d={columnPath(x, y, innerH - y)}
                  fill={color}
                  opacity={active === null || active === i ? 1 : 0.55}
                />
              );
            })}
            {labelIdx.map((i) => (
              <text
                key={i}
                x={i * band + band / 2}
                y={innerH + 18}
                textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}
                className={styles.tick}
              >
                {data[i].label}
              </text>
            ))}
          </g>
        </svg>
        )}
        {activeCol && (
          <div
            className={styles.tooltip}
            style={{
              left: tipLeft,
              transform: tipLeft > width * 0.6 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
            }}
            role="status"
          >
            <TooltipRows
              title={activeCol.label}
              rows={[{ key: "v", label: valueLabel, value: valueFormat(activeCol.value) }]}
            />
          </div>
        )}
      </div>
      <DataTable
        caption={caption}
        columns={["", valueLabel]}
        rows={data.map((d) => [d.label, valueFormat(d.value)])}
      />
    </figure>
  );
}
