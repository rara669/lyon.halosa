"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./SiteHeader.module.css";

const NAV = [
  { href: "/", label: "Live" },
  { href: "/tcl", label: "TCL" },
  { href: "/historique", label: "Historique" },
  { href: "/analyses", label: "Analyses" },
  { href: "/catalogue", label: "Catalogue" },
  { href: "/sante", label: "Santé" },
  { href: "/architecture", label: "Architecture" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <header className={styles.header}>
      <a href="#contenu" className={styles.skip}>
        Aller au contenu
      </a>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand}>
          <span className={styles.mark} aria-hidden="true" />
          Lyon<span className={styles.brandLight}>Data</span>
        </Link>
        <nav aria-label="Navigation principale">
          <ul className={styles.nav}>
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={styles.link}
                  aria-current={isActive(item.href) ? "page" : undefined}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
