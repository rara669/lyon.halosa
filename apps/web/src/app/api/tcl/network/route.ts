import { getTclNetwork } from "@/lib/queries";

// Carte du réseau (~2 Mo de tracés, ~500 Ko compressés) : chargée à la demande
// par le navigateur plutôt qu'embarquée dans le HTML de la page.
// Les référentiels ne changent qu'une fois par jour → cache navigateur d'une heure.
export async function GET() {
  const network = await getTclNetwork();
  if (!network) {
    return Response.json({ error: "Base de données indisponible" }, { status: 503 });
  }
  return Response.json(network, {
    headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" },
  });
}
