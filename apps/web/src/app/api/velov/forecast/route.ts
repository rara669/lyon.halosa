import type { NextRequest } from "next/server";
import { getVelovForecast } from "@/lib/queries";

// Prévision à 1 h des vélos disponibles, pour toutes les stations ou une seule
// (?station=8011). Méthode et précision : page /analyses#prevision-velov.
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("station");
  const station = raw === null ? undefined : Number(raw);
  if (station !== undefined && !Number.isInteger(station)) {
    return Response.json({ error: "Paramètre station invalide (entier attendu)" }, { status: 400 });
  }
  const rows = await getVelovForecast(station);
  if (!rows) {
    return Response.json({ error: "Base de données indisponible" }, { status: 503 });
  }
  if (station !== undefined && rows.length === 0) {
    return Response.json({ error: `Station ${station} inconnue ou fermée` }, { status: 404 });
  }
  return Response.json(
    { generated_at: new Date().toISOString(), stations: rows },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
