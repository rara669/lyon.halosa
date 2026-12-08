"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./board.module.css";

/** Découpe "2 172 vélos" en mots, chaque caractère gardant son index dans la chaîne. */
function toWords(value: string) {
  const words: { char: string; i: number }[][] = [[]];
  [...value].forEach((char, i) => {
    if (char === " " || char === " " || char === " ") words.push([]);
    else words[words.length - 1].push({ char, i });
  });
  return words.filter((w) => w.length > 0);
}

/**
 * Valeur en volets de tableau d'affichage. Quand la valeur change, seuls les
 * caractères modifiés basculent (rotation sur l'axe horizontal, décalée de
 * gauche à droite). Lecteurs d'écran : la valeur entière, une fois.
 */
export function Flap({ value }: { value: string }) {
  const previous = useRef(value);
  const [flipped, setFlipped] = useState<{ version: number; changed: boolean[] }>({
    version: 0,
    changed: [],
  });

  useEffect(() => {
    const before = previous.current;
    if (before === value) return;
    previous.current = value;
    const changed = [...value].map((c, i) => before[i] !== c);
    setFlipped((f) => ({ version: f.version + 1, changed }));
  }, [value]);

  return (
    <span className={styles.flap} role="img" aria-label={value}>
      {toWords(value).map((word, w) => (
        <span key={w} className={styles.word} aria-hidden="true">
          {word.map(({ char, i }) => {
            const flip = flipped.changed[i];
            return (
              <span
                key={flip ? `${i}-${flipped.version}` : i}
                className={flip ? `${styles.cell} ${styles.flip}` : styles.cell}
                style={flip ? ({ "--i": i } as React.CSSProperties) : undefined}
              >
                {char}
              </span>
            );
          })}
        </span>
      ))}
    </span>
  );
}
