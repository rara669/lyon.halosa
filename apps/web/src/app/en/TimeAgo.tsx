"use client";

import { useEffect, useState } from "react";

const TZ = "Europe/Paris";

const absolute = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function ago(date: Date, now: number) {
  const seconds = Math.max(0, Math.round((now - date.getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

/**
 * English twin of <Ago>: "updated 3 min ago", refreshed every 30 s. Before
 * mount (server render) it prints the absolute Lyon time, so the clock never
 * causes a hydration mismatch.
 */
export function TimeAgo({ date, prefix = "" }: { date: Date | string | null | undefined; prefix?: string }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  if (!date) return <span>{prefix}never</span>;
  const d = new Date(date);
  const full = `${absolute.format(d)} (Lyon time)`;
  return (
    <time dateTime={d.toISOString()} title={full}>
      {prefix}
      {now === null ? `on ${absolute.format(d)}` : ago(d, now)}
    </time>
  );
}
