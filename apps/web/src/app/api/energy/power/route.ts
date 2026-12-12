import type { NextRequest } from "next/server";
import { getPowerDaily, getPowerLive, getPowerRecent } from "@/lib/energy";

// Mix électrique d'Auvergne-Rhône-Alpes (RTE éCO2mix) : dernier quart d'heure, les
// `hours` dernières heures (1 à 168, 48 par défaut) et les 30 derniers jours.
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("hours");
  const hours = raw === null ? 48 : Number(raw);
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) {
    return Response.json(
      { error: "Paramètre hours invalide (entier de 1 à 168 attendu)" },
      { status: 400 },
    );
  }
  const [live, recent, daily] = await Promise.all([
    getPowerLive(),
    getPowerRecent(hours),
    getPowerDaily(30),
  ]);
  if (!live || !recent || !daily) {
    return Response.json({ error: "Base de données indisponible" }, { status: 503 });
  }
  return Response.json(
    {
      generated_at: new Date().toISOString(),
      region: "Auvergne-Rhône-Alpes",
      source: "RTE éCO2mix temps réel (ODRÉ), licence Etalab 2.0",
      live: live[0] ?? null,
      quarter_hours: recent,
      daily,
    },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
