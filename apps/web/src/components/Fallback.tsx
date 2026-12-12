import Link from "next/link";
import { Board, type BoardRow } from "./board/Board";
import { PageBody, PageHeader } from "./PageHeader";
import styles from "./Fallback.module.css";

/** Correspondances proposées quand une page manque ou échoue. */
const DESTINATIONS = [
  { href: "/", title: "Live", text: "Lyon en ce moment : météo, Vélo'v, TCL, qualité de l'air." },
  { href: "/tcl", title: "TCL", text: "Le réseau, ses perturbations et sa ponctualité." },
  { href: "/historique", title: "Historique", text: "Ce que les données racontent dans le temps." },
  { href: "/sante", title: "Santé", text: "Fraîcheur des sources et état des pipelines." },
];

/**
 * Page de secours (404, erreur) : même grammaire que les autres routes, un
 * bandeau de nuit avec son tableau d'une ligne, puis les correspondances.
 */
export function Fallback({
  title,
  lede,
  row,
  caption,
  actions,
}: {
  title: string;
  lede: React.ReactNode;
  row: BoardRow;
  caption: string;
  actions?: React.ReactNode;
}) {
  return (
    <>
      <PageHeader title={title} board={<Board rows={[row]} caption={caption} valueHead="Code" />}>
        {lede}
      </PageHeader>
      <PageBody>
        {actions && <div className={styles.actions}>{actions}</div>}
        <nav aria-label="Correspondances" className={styles.destinations}>
          <h2 className={styles.heading}>Correspondances</h2>
          <ul>
            {DESTINATIONS.map((d) => (
              <li key={d.href}>
                <Link href={d.href} className={styles.link}>
                  <span className={styles.title}>{d.title}</span>
                  <span>{d.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </PageBody>
    </>
  );
}
