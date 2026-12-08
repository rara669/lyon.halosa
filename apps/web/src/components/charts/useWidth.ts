"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * Largeur réelle du conteneur : le SVG est dessiné à taille réelle (texte net).
 * `null` tant que le conteneur n'a pas de vraie largeur → on ne dessine rien
 * plutôt qu'un graphique à une largeur arbitraire.
 *
 * Une largeur nulle (contenu encore caché par une frontière <Suspense> pendant
 * le streaming) n'est jamais retenue : on remesure à l'affichage
 * (IntersectionObserver), à chaque redimensionnement (ResizeObserver) et sur
 * quelques images au démarrage.
 */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setWidth((prev) => (prev === Math.max(200, w) ? prev : Math.max(200, w)));
    };
    measure();

    const resize = new ResizeObserver(measure);
    resize.observe(el);
    const visible = new IntersectionObserver(measure);
    visible.observe(el);

    // quelques images au démarrage : couvre un layout qui se stabilise tard (polices, streaming)
    let frames = 0;
    let raf = requestAnimationFrame(function tick() {
      measure();
      if (++frames < 30) raf = requestAnimationFrame(tick);
    });

    return () => {
      resize.disconnect();
      visible.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  return [ref, width] as const;
}
