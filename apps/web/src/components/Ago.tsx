"use client";

import { useEffect, useState } from "react";
import { fmtAgo, fmtDateTime } from "@/lib/format";

/**
 * "il y a 3 min", mis à jour toutes les 30 s. Avant montage (rendu serveur),
 * on affiche la date absolue : pas d'écart d'hydratation lié à l'horloge.
 */
export function Ago({ date, prefix = "" }: { date: Date | string | null | undefined; prefix?: string }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  if (!date) return <span>{prefix}jamais</span>;
  return (
    <time dateTime={new Date(date).toISOString()} title={fmtDateTime(date)}>
      {prefix}
      {now === null ? fmtDateTime(date) : fmtAgo(date, now)}
    </time>
  );
}
