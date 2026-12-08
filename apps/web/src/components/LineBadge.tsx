import styles from "./LineBadge.module.css";

/** Texte blanc ou bleu nuit selon la luminance de la couleur officielle de la ligne. */
function inkFor(hex: string | null) {
  const m = hex?.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return "#ffffff";
  const [r, g, b] = m.slice(1).map((c) => {
    const v = parseInt(c, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // contraste avec le blanc vs avec l'encre de nuit (#2a1f2d, luminance ≈ 0,017)
  return (1.05 / (lum + 0.05) >= (lum + 0.05) / 0.066 ? "#ffffff" : "#2a1f2d");
}

/** Pastille de ligne TCL : fond à la couleur officielle de la ligne. */
export function LineBadge({ code, color }: { code: string | null; color: string | null }) {
  const bg = color && /^#?[0-9a-f]{6}$/i.test(color) ? (color.startsWith("#") ? color : `#${color}`) : null;
  return (
    <span
      className={styles.badge}
      style={bg ? { background: bg, color: inkFor(bg) } : undefined}
    >
      {code ?? "?"}
    </span>
  );
}
