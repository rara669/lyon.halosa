"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { isEnglishPath } from "./SiteFooterText";
import styles from "./SiteHeader.module.css";

const NAV = [
  { href: "/", label: "Live" },
  { href: "/tcl", label: "TCL" },
  { href: "/energie", label: "Énergie" },
  { href: "/historique", label: "Historique" },
  { href: "/analyses", label: "Analyses" },
  { href: "/catalogue", label: "Catalogue" },
  { href: "/sante", label: "Santé" },
  { href: "/architecture", label: "Architecture" },
  { href: "/en", label: "EN", lang: "en", title: "Lyon Data in English, in two minutes" },
];

const clockFmt = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Europe/Paris",
});

/** Horloge de gare, heure de Lyon. Rien avant le montage : pas d'écart d'hydratation. */
function StationClock({ english }: { english: boolean }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  const [hh, mm, ss] = now ? clockFmt.format(now).split(":") : ["--", "--", "--"];
  return (
    // aria-label est ignoré sur un <p> : libellé masqué lu avant l'heure
    <p className={styles.clock}>
      {english ? (
        <span className="visually-hidden" lang="en">
          Time in Lyon:{" "}
        </span>
      ) : (
        <span className="visually-hidden">Heure à Lyon&nbsp;: </span>
      )}
      <span className={styles.hhmm}>
        {hh}
        <span className={styles.colon}>:</span>
        {mm}
      </span>
      <span className={styles.ss} aria-hidden="true">
        {ss}
      </span>
    </p>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  // Sur /en, les textes propres à l'en-tête passent en anglais ; les intitulés
  // de navigation restent ceux des pages, en français.
  const english = isEnglishPath(pathname);

  return (
    <header className={styles.header}>
      <a href="#contenu" className={styles.skip} lang={english ? "en" : undefined}>
        {english ? "Skip to content" : "Aller au contenu"}
      </a>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand} aria-label="Lyon Data, accueil">
          <span className={styles.mark} aria-hidden="true">
            {/* lumignon : la bougie dans son verre, posée aux fenêtres le 8 décembre */}
            <svg viewBox="0 0 20 20" width="20" height="20">
              <path d="M10 2.2c1.9 2 2.6 3.7 2.6 5 0 1.5-1.2 2.6-2.6 2.6S7.4 8.7 7.4 7.2c0-1.3.7-3 2.6-5Z" fill="var(--lumignon)" />
              <path d="M5.5 10.5h9l-1.3 7.3H6.8Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </span>
          Lyon Data
        </Link>
        <nav aria-label="Navigation principale" className={styles.navWrap}>
          <ul className={styles.nav}>
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={styles.link}
                  lang={item.lang}
                  hrefLang={item.lang}
                  title={item.title}
                  aria-current={isActive(item.href) ? "page" : undefined}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <StationClock english={english} />
      </div>
    </header>
  );
}
