"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * Largeur réelle du conteneur : le SVG est dessiné à taille réelle (texte net).
 * `null` tant que le conteneur n'est pas mesuré → on ne dessine rien plutôt
 * qu'un graphique à une largeur arbitraire qui déborderait de sa carte.
 */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(200, Math.floor(el.getBoundingClientRect().width)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}
