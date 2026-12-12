// Accès PostgreSQL côté serveur uniquement (rôle `web_reader`, lecture seule
// sur les schémas marts et ops). Jamais importé par un composant client.
import postgres from "postgres";
import { connection } from "next/server";

type Sql = ReturnType<typeof postgres>;

/**
 * Plafond d'attente d'une section de page. Base arrêtée ou en redémarrage :
 * postgres.js met les requêtes en file et retente la connexion avec un délai
 * croissant, si bien qu'une page pourrait rester en chargement plus d'une
 * minute. Passé ce délai, la section affiche « indisponible ».
 */
const QUERY_TIMEOUT_MS = 10_000;

// Une seule connexion partagée, même quand Next recharge les modules en dev.
const globalForDb = globalThis as unknown as { lyonSql?: Sql };

const sql: Sql =
  globalForDb.lyonSql ??
  postgres(process.env.DATABASE_URL ?? "postgres://localhost:5432/lyon", {
    max: 5,
    idle_timeout: 30,
    connect_timeout: 5,
    connection: {
      application_name: "lyon-web",
      // côté serveur : une requête lente ne monopolise pas une des 5 connexions
      statement_timeout: QUERY_TIMEOUT_MS,
    },
    // numeric / bigint arrivent en texte par défaut : on veut des nombres JS.
    types: {
      numeric: {
        to: 1700,
        from: [1700],
        serialize: (x: number) => String(x),
        parse: (x: string) => Number(x),
      },
      bigint: {
        to: 20,
        from: [20],
        serialize: (x: number) => String(x),
        parse: (x: string) => Number(x),
      },
    },
  });

if (process.env.NODE_ENV !== "production") globalForDb.lyonSql = sql;

/**
 * Exécute une requête au moment de la requête HTTP (jamais au build).
 * Retourne `null` si la base est indisponible : chaque section de page affiche
 * alors un état "données indisponibles" au lieu de faire planter toute la page.
 */
export async function db<T>(run: (sql: Sql) => Promise<T>): Promise<T | null> {
  // Sans ça, Next tenterait la requête pendant le prérendu du build.
  await connection();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`pas de réponse de la base après ${QUERY_TIMEOUT_MS} ms`)),
      QUERY_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([run(sql), timeout]);
  } catch (error) {
    console.error("[db]", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
