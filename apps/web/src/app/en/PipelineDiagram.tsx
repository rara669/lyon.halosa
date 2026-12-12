import styles from "./en.module.css";

/**
 * The data pipeline as a supply chain: four stages drawn as small pieces of
 * the departure board (night ground, amber step numbers) linked by ink arrows
 * on the platform. Two layouts of the same drawing: a row on wide screens, a
 * column on phones (only one is displayed, so assistive tech reads it once).
 */
type Stage = {
  verb: string;
  product: string;
  layer: string;
  band: string;
  lines: string[];
};

const STAGES: Stage[] = [
  {
    verb: "Mine",
    product: "Raw ore",
    layer: "Bronze layer",
    band: "var(--series-1)",
    lines: ["Public data collected", "every 2 to 60 minutes,", "kept exactly as received"],
  },
  {
    verb: "Refine",
    product: "Clean tables",
    layer: "Silver layer",
    band: "var(--board-dim)",
    lines: ["Typed, de-duplicated,", "placed on the map,", "history kept"],
  },
  {
    verb: "Inspect",
    product: "Quality control",
    layer: "Automatic tests",
    band: "var(--board-ok)",
    lines: ["Every run is checked:", "duplicates, gaps,", "late or wrong data"],
  },
  {
    verb: "Deliver",
    product: "Finished products",
    layer: "Gold layer",
    band: "var(--lumignon)",
    lines: ["Live pages, analyses", "and a free public API", "anyone can use"],
  },
];

const TITLE = "The Lyon Data pipeline as a supply chain";

/** "122 automatic tests" when the last dbt run is known, otherwise no number at all. */
function testsLabel(tests: number | null) {
  return tests === null ? "Automatic tests" : `${new Intl.NumberFormat("en-GB").format(tests)} automatic tests`;
}

function describe(tests: number | null, direction: string) {
  return (
    `Four stages ${direction}. 1, Mine: public data is collected every 2 to 60 minutes and stored untouched as raw ore (bronze layer). ` +
    "2, Refine: it is cleaned into consistent tables (silver layer). " +
    `3, Inspect: ${testsLabel(tests).toLowerCase()} check every run${tests === null ? "" : " (count read from the last run)"}. ` +
    "4, Deliver: finished products, meaning live pages, analyses and a public API (gold layer)."
  );
}

function Stage({ x, y, w, h, i, s }: { x: number; y: number; w: number; h: number; i: number; s: Stage }) {
  const pad = 18;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height={h} rx={4} className={styles.svgBox} />
      <rect width={w} height={6} rx={2} fill={s.band} />
      <text x={pad} y={44} className={styles.svgStep}>
        {i + 1} · {s.verb.toUpperCase()}
      </text>
      <text x={pad} y={74} className={styles.svgProduct}>
        {s.product}
      </text>
      <text x={pad} y={96} className={styles.svgLayer}>
        {s.layer.toUpperCase()}
      </text>
      {s.lines.map((line, j) => (
        <text key={line} x={pad} y={126 + j * 22} className={styles.svgLine}>
          {line}
        </text>
      ))}
    </g>
  );
}

function ArrowRight({ x, y, len }: { x: number; y: number; len: number }) {
  return (
    <g className={styles.svgArrow}>
      <line x1={x} y1={y} x2={x + len - 9} y2={y} />
      <path d={`M ${x + len - 12} ${y - 7} L ${x + len} ${y} L ${x + len - 12} ${y + 7} Z`} />
    </g>
  );
}

function ArrowDown({ x, y, len }: { x: number; y: number; len: number }) {
  return (
    <g className={styles.svgArrow}>
      <line x1={x} y1={y} x2={x} y2={y + len - 9} />
      <path d={`M ${x - 7} ${y + len - 12} L ${x} ${y + len} L ${x + 7} ${y + len - 12} Z`} />
    </g>
  );
}

/**
 * `tests`: number of dbt tests in the last full run, read live from the
 * database; null when it is unavailable (the label then carries no number,
 * so nothing goes stale).
 */
export function PipelineDiagram({ tests }: { tests: number | null }) {
  const stages = STAGES.map((s) =>
    s.verb === "Inspect" ? { ...s, layer: testsLabel(tests) } : s,
  );
  // wide: 4 × 214 boxes, 48 px arrows → 1000 × 196
  const W = 214;
  const H = 196;
  const GAP = 48;
  // narrow: full-width boxes stacked with 36 px arrows → 340 × 892
  const NH = 196;
  const NGAP = 36;
  return (
    <figure className={styles.diagram}>
      <svg
        viewBox="0 0 1000 196"
        className={styles.diagramWide}
        role="img"
        aria-labelledby="pipe-wide-title pipe-wide-desc"
      >
        <title id="pipe-wide-title">{TITLE}</title>
        <desc id="pipe-wide-desc">{describe(tests, "from left to right")}</desc>
        {stages.map((s, i) => (
          <Stage key={s.verb} x={i * (W + GAP)} y={0} w={W} h={H} i={i} s={s} />
        ))}
        {[0, 1, 2].map((i) => (
          <ArrowRight key={i} x={i * (W + GAP) + W + 6} y={H / 2} len={GAP - 12} />
        ))}
      </svg>
      <svg
        viewBox={`0 0 340 ${4 * NH + 3 * NGAP}`}
        className={styles.diagramNarrow}
        role="img"
        aria-labelledby="pipe-narrow-title pipe-narrow-desc"
      >
        <title id="pipe-narrow-title">{TITLE}</title>
        <desc id="pipe-narrow-desc">{describe(tests, "from top to bottom")}</desc>
        {stages.map((s, i) => (
          <Stage key={s.verb} x={0} y={i * (NH + NGAP)} w={340} h={NH} i={i} s={s} />
        ))}
        {[0, 1, 2].map((i) => (
          <ArrowDown key={i} x={170} y={i * (NH + NGAP) + NH + 6} len={NGAP - 12} />
        ))}
      </svg>
    </figure>
  );
}
