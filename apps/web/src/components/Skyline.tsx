/**
 * Silhouette de Lyon un soir de Fête des Lumières : la colline de Fourvière
 * (basilique et tour métallique), puis les maisons hautes et étroites du
 * Vieux-Lyon, quelques fenêtres éclairées de lumignons. Dessin maison.
 *
 * Fenêtres : positions fixes (pas d'aléatoire, rendu serveur = rendu client).
 */

type House = { x: number; w: number; h: number; roof: "pitch" | "flat" | "hip"; lit: number[] };

// x, largeur, hauteur, toit, fenêtres allumées (index colonne*10+rang)
const HOUSES: House[] = [
  { x: 0, w: 46, h: 46, roof: "pitch", lit: [1, 12] },
  { x: 48, w: 34, h: 58, roof: "hip", lit: [0, 11] },
  { x: 84, w: 40, h: 51, roof: "flat", lit: [2] },
  { x: 126, w: 30, h: 64, roof: "pitch", lit: [1, 10, 12] },
  { x: 158, w: 44, h: 48, roof: "hip", lit: [11] },
  { x: 204, w: 36, h: 61, roof: "pitch", lit: [0, 2] },
  { x: 242, w: 50, h: 45, roof: "flat", lit: [10, 21] },
  { x: 294, w: 32, h: 56, roof: "pitch", lit: [1] },
  { x: 328, w: 42, h: 53, roof: "hip", lit: [0, 11, 12] },
  { x: 372, w: 36, h: 66, roof: "pitch", lit: [2, 10] },
  { x: 410, w: 48, h: 48, roof: "flat", lit: [1, 20] },
  { x: 460, w: 30, h: 59, roof: "pitch", lit: [0] },
  { x: 492, w: 44, h: 50, roof: "hip", lit: [10, 11] },
  { x: 538, w: 38, h: 62, roof: "pitch", lit: [1, 12] },
  { x: 578, w: 46, h: 46, roof: "flat", lit: [0, 21] },
  { x: 626, w: 34, h: 56, roof: "hip", lit: [11] },
  { x: 662, w: 42, h: 51, roof: "pitch", lit: [2, 10] },
  { x: 706, w: 36, h: 64, roof: "pitch", lit: [0, 11] },
  { x: 744, w: 50, h: 45, roof: "flat", lit: [12] },
  { x: 796, w: 32, h: 58, roof: "hip", lit: [1, 10] },
  { x: 830, w: 44, h: 50, roof: "pitch", lit: [0, 20] },
  { x: 876, w: 38, h: 61, roof: "pitch", lit: [11, 2] },
  { x: 916, w: 46, h: 48, roof: "flat", lit: [10] },
  { x: 964, w: 36, h: 54, roof: "hip", lit: [0, 12] },
];

const BASE = 160;

function house({ x, w, h, roof, lit }: House, i: number) {
  const top = BASE - h;
  const roofPath =
    roof === "pitch"
      ? `M${x},${top} L${x + w / 2},${top - 14} L${x + w},${top} Z`
      : roof === "hip"
        ? `M${x},${top} L${x + 6},${top - 9} L${x + w - 6},${top - 9} L${x + w},${top} Z`
        : `M${x},${top} L${x},${top - 4} L${x + w},${top - 4} L${x + w},${top} Z`;
  const cols = Math.max(2, Math.floor((w - 8) / 10));
  const rows = Math.max(2, Math.floor((h - 14) / 16));
  const windows = [];
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const on = lit.includes(c * 10 + r);
      windows.push(
        <rect
          key={`${c}-${r}`}
          x={x + 6 + c * ((w - 12) / cols) + 1}
          y={top + 8 + r * 16}
          width={4}
          height={7}
          rx={1}
          fill={on ? "var(--lumignon)" : "var(--board-rule)"}
          opacity={on ? 0.95 : 0.7}
        />,
      );
    }
  }
  return (
    <g key={i}>
      <rect x={x} y={top} width={w} height={h} fill="var(--board-2)" />
      <path d={roofPath} fill="var(--board-2)" />
      {windows}
    </g>
  );
}

export function Skyline({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 1000 160"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      {/* Colline de Fourvière */}
      <path d="M0,160 L0,118 C120,104 210,84 300,82 C390,80 470,98 560,112 C640,124 760,128 1000,130 L1000,160 Z" fill="#221d3b" />
      {/* Basilique Notre-Dame de Fourvière : nef et quatre tours octogonales */}
      <g fill="#2f2950" transform="translate(0 40)">
        <rect x="246" y="24" width="96" height="22" />
        <path d="M262,24 L294,10 L326,24 Z" />
        <rect x="240" y="8" width="13" height="38" />
        <rect x="257" y="12" width="11" height="34" />
        <rect x="320" y="12" width="11" height="34" />
        <rect x="335" y="8" width="13" height="38" />
        <path d="M240,8 L246.5,2 L253,8 Z M335,8 L341.5,2 L348,8 Z" />
        <rect x="292" y="3" width="3" height="8" />
      </g>
      {/* Tour métallique de Fourvière */}
      <g transform="translate(0 30)">
        <path d="M402,60 L408,10 L410,10 L416,60 Z M400,60 L418,60 L418,63 L400,63 Z" fill="#2f2950" />
        <rect x="408.2" y="4" width="1.6" height="7" fill="#2f2950" />
      </g>
      {/* Vieux-Lyon */}
      {HOUSES.map(house)}
    </svg>
  );
}
