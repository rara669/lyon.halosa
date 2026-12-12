"use client"; // les error boundaries sont des composants client

import Link from "next/link";
import { useEffect } from "react";
import { PageBody, PageHeader } from "@/components/PageHeader";
import styles from "@/components/Fallback.module.css";
import "./globals.css";

/**
 * Dernier recours : erreur dans la mise en page racine elle-même. Remplace tout
 * le document (ni en-tête ni pied, polices système), d'où le strict minimum.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="fr">
      <body>
        <title>Erreur · Lyon Data</title>
        <main id="contenu">
          <PageHeader title="Lyon Data est momentanément interrompu">
            <p>
              Le site n&apos;a pas pu s&apos;afficher. La collecte des données tourne à part du
              site : réessayez dans un instant.
            </p>
          </PageHeader>
          <PageBody>
            <div className={styles.actions}>
              <button type="button" className={styles.button} onClick={() => retry()}>
                Réessayer
              </button>
              <Link href="/">Retour au live</Link>
            </div>
          </PageBody>
        </main>
      </body>
    </html>
  );
}
