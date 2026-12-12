"use client"; // les error boundaries sont des composants client

import Link from "next/link";
import { useEffect } from "react";
import { Fallback } from "@/components/Fallback";
import styles from "@/components/Fallback.module.css";

/**
 * Erreur imprévue dans une page (l'en-tête et le pied restent affichés).
 * Une base indisponible n'arrive pas ici : chaque section l'affiche elle-même
 * (voir src/lib/db.ts). En production, le message d'une erreur serveur est
 * masqué par Next ; seul `digest` permet de la retrouver dans les journaux.
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;

  return (
    <Fallback
      title="Correspondance interrompue"
      caption="Affichage de la page"
      lede={
        <p>
          Cette page n&apos;a pas pu s&apos;afficher. La collecte des données tourne à part du
          site : réessayez dans un instant, ou consultez l&apos;état des pipelines.
        </p>
      }
      row={{
        key: "erreur",
        time: null,
        label: "Affichage de la page",
        value: "ERREUR",
        detail: "Incident pendant le rendu",
        state: { tone: "late", label: "Interrompu" },
      }}
      actions={
        <>
          <button type="button" className={styles.button} onClick={() => retry()}>
            Réessayer
          </button>
          <Link href="/sante">État des pipelines</Link>
          {digest && <span className={styles.reference}>Référence : {digest}</span>}
        </>
      }
    />
  );
}
