"use client";

import { useMemo, useState } from "react";
import { EmptyState } from "@/components/Card";
import { formatter, type FormatKind } from "@/lib/format";
import { DataTable, Legend, TooltipRows, type Series } from "./ChartParts";
import { countPlotted, extent, linear, niceTicks, spreadIndices, toNumber } from "./scale";
import { useWidth } from "./useWidth";
import styles from "./charts.module.css";

type Datum = Record<string, unknown>;

type LineChartProps = {
  /** nom accessible du graphique */
  caption: string;
  data: Datum[];
  /** clé de l'axe X (date ou nombre) */
  x: string;
  series: Series[];
  xFormat: FormatKind;
  tooltipXFormat?: FormatKind;
  yFormat: FormatKind;
  height?: number;
  /** forcer le domaine Y (ex. [0, 1] pour une part) */
  yDomain?: [number, number];
  /** voile sous la courbe (série unique uniquement) */
  area?: boolean;
  /**
   * Nombre minimal d'abscisses avec au moins une valeur pour tracer (2 par défaut :
   * une courbe d'un seul point n'est qu'un axe vide avec une graduation).
   */
  minPoints?: number;
  /** texte affiché à la place du graphique quand il n'y a pas assez de points */
  emptyText?: React.ReactNode;
};

const M = { top: 12, right: 16, bottom: 26, left: 48 };

/**
 * Courbes. Sans assez de points (moins de `minPoints` abscisses avec une valeur),
 * affiche un état vide plutôt que des axes vides.
 */
export function LineChart({ minPoints = 2, emptyText, ...props }: LineChartProps) {
  const nPlotted = countPlotted(
    props.data,
    props.x,
    props.series.map((s) => s.key),
  );
  if (nPlotted < minPoints) {
    return (
      <EmptyState>
        {emptyText ??
          (nPlotted === 0
            ? "Pas encore de données à tracer."
            : "Pas encore assez de points pour tracer une courbe : elle apparaîtra avec les prochains relevés.")}
      </EmptyState>
    );
  }
  return <LineChartPlot {...props} />;
}

function LineChartPlot({
  caption,
  data,
  x,
  series,
  xFormat: xKind,
  tooltipXFormat: tipKind,
  yFormat: yKind,
  height = 240,
  yDomain,
  area = false,
}: Omit<LineChartProps, "minPoints" | "emptyText">) {
  const [ref, measured] = useWidth<HTMLDivElement>();
  const width = measured ?? 0;
  const [active, setActive] = useState<number | null>(null);
  const xFormat = formatter(xKind);
  const tooltipXFormat = formatter(tipKind ?? xKind);
  const yFormat = formatter(yKind);

  const points = useMemo(
    () =>
      data
        .map((d) => ({
          x: toNumber(d[x]),
          ys: series.map((s) => toNumber(d[s.key])),
        }))
        .filter((p): p is { x: number; ys: (number | null)[] } => p.x !== null)
        .sort((a, b) => a.x - b.x),
    [data, x, series],
  );

  const innerW = width - M.left - M.right;
  const innerH = height - M.top - M.bottom;
  const [x0, x1] = extent(points.map((p) => p.x));
  const yValues = points.flatMap((p) => p.ys.filter((v): v is number => v !== null));
  const [rawMin, rawMax] = yDomain ?? extent(yValues);
  const yTicks = niceTicks(Math.min(rawMin, yDomain ? rawMin : Math.min(0, rawMin)), rawMax, 4);
  const yMin = yDomain ? yDomain[0] : yTicks[0];
  const yMax = yDomain ? yDomain[1] : yTicks[yTicks.length - 1];
  const sx = linear([x0, x1], [0, innerW]);
  const sy = linear([yMin, yMax], [innerH, 0]);
  const ticksY = yDomain ? niceTicks(yDomain[0], yDomain[1], 4) : yTicks;

  // Chemins : un trou dans les données coupe la ligne au lieu de l'interpoler.
  const paths = series.map((_, si) => {
    let d = "";
    let pen = false;
    for (const p of points) {
      const v = p.ys[si];
      if (v === null) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  });

  const areaPath =
    area && series.length === 1 && points.length > 1
      ? `${paths[0]}L${sx(points[points.length - 1].x).toFixed(1)},${innerH}L${sx(points[0].x).toFixed(1)},${innerH}Z`
      : null;

  // Étiquettes d'axe : jamais deux fois la même (ex. « dim. 6 » sur deux ticks d'un même jour)
  const xLabelIdx = spreadIndices(points.length, Math.max(2, Math.floor(innerW / 90))).filter(
    (i, k, all) => k === 0 || xFormat(points[i].x) !== xFormat(points[all[k - 1]].x),
  );

  const nearest = (px: number) => {
    let best = 0;
    let bestDist = Infinity;
    points.forEach((p, i) => {
      const dist = Math.abs(sx(p.x) - px);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    return best;
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!points.length) return;
    if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? points.length) - 1));
    else if (e.key === "ArrowRight") setActive((a) => Math.min(points.length - 1, (a ?? -1) + 1));
    else return;
    e.preventDefault();
  };

  const activePoint = active !== null ? points[active] : null;
  const tipLeft = activePoint ? M.left + sx(activePoint.x) : 0;

  return (
    <figure className={styles.figure}>
      <Legend series={series} shape="line" />
      <div
        ref={ref}
        className={styles.plot}
        style={{ minHeight: height }}
        tabIndex={0}
        role="img"
        aria-label={`${caption}. Flèches gauche/droite pour parcourir les valeurs.`}
        onKeyDown={onKey}
        onFocus={() => setActive(points.length - 1)}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setActive(nearest(e.clientX - rect.left - M.left));
        }}
      >
        {measured !== null && (
        <svg width={width} height={height} aria-hidden="true">
          <g transform={`translate(${M.left},${M.top})`}>
            {ticksY.map((t) => (
              <g key={t} transform={`translate(0,${sy(t)})`}>
                <line x2={innerW} className={t === 0 ? styles.baseline : styles.grid} />
                <text x={-8} dy="0.32em" textAnchor="end" className={styles.tick}>
                  {yFormat(t)}
                </text>
              </g>
            ))}
            {xLabelIdx.map((i) => (
              <text
                key={i}
                x={sx(points[i].x)}
                y={innerH + 18}
                textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
                className={styles.tick}
              >
                {xFormat(points[i].x)}
              </text>
            ))}
            {areaPath && <path d={areaPath} fill="var(--series-1-wash)" />}
            {paths.map((d, i) => (
              <path key={series[i].key} d={d} className={styles.line} stroke={series[i].color} />
            ))}
            {activePoint && (
              <g>
                <line
                  x1={sx(activePoint.x)}
                  x2={sx(activePoint.x)}
                  y2={innerH}
                  className={styles.crosshair}
                />
                {activePoint.ys.map((v, i) =>
                  v === null ? null : (
                    <circle
                      key={series[i].key}
                      cx={sx(activePoint.x)}
                      cy={sy(v)}
                      r={4.5}
                      fill={series[i].color}
                      className={styles.dot}
                    />
                  ),
                )}
              </g>
            )}
          </g>
        </svg>
        )}
        {activePoint && (
          <div
            className={styles.tooltip}
            style={{
              left: tipLeft,
              transform: tipLeft > width * 0.6 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
            }}
            role="status"
          >
            <TooltipRows
              title={tooltipXFormat(activePoint.x)}
              rows={series.map((s, i) => ({
                key: s.key,
                color: series.length > 1 ? s.color : undefined,
                label: s.label,
                value: activePoint.ys[i] === null ? "–" : yFormat(activePoint.ys[i] as number),
              }))}
            />
          </div>
        )}
      </div>
      <DataTable
        caption={caption}
        columns={["", ...series.map((s) => s.label)]}
        rows={points.map((p) => [
          tooltipXFormat(p.x),
          ...p.ys.map((v) => (v === null ? "–" : yFormat(v))),
        ])}
      />
    </figure>
  );
}
