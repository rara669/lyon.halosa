import { getLiveData } from "@/lib/queries";

// Données live pour le rafraîchissement automatique de la page d'accueil.
// La requête en base rend la route dynamique (jamais prérendue au build).
export async function GET() {
  const data = await getLiveData();
  if (!data) {
    return Response.json({ error: "Base de données indisponible" }, { status: 503 });
  }
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
