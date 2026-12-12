import type { NextRequest } from "next/server";
import {
  FUEL_CODES,
  getBrentLatest,
  getFuelCheapest,
  getFuelSummary,
  getFuelVsBrent,
  getPassthrough,
  isFuelCode,
} from "@/lib/energy";

// Prix à la pompe dans la Métropole de Lyon face au Brent : synthèse par carburant,
// stations les moins chères, comparaison jour par jour et transmission des variations.
// ?fuel=gazole (gazole, e10, sp98, sp95, e85, gplc) pour un seul carburant.
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("fuel");
  if (raw !== null && !isFuelCode(raw)) {
    return Response.json(
      { error: `Paramètre fuel invalide (valeurs : ${FUEL_CODES.join(", ")})` },
      { status: 400 },
    );
  }
  const fuel = raw ?? undefined;
  const [summary, cheapest, vsBrent, passthrough, brent] = await Promise.all([
    getFuelSummary(),
    getFuelCheapest(5, fuel),
    getFuelVsBrent(120, fuel),
    getPassthrough(fuel),
    getBrentLatest(),
  ]);
  if (!summary || !cheapest || !vsBrent || !passthrough || !brent) {
    return Response.json({ error: "Base de données indisponible" }, { status: 503 });
  }
  return Response.json(
    {
      generated_at: new Date().toISOString(),
      sources: [
        "Prix des carburants en France, flux instantané (data.economie.gouv.fr), licence Etalab 2.0",
        "Brent daté, EIA via FRED (série DCOILBRENTEU)",
        "Taux de référence BCE EUR/USD",
      ],
      fuels: fuel ? summary.filter((s) => s.fuel_code === fuel) : summary,
      cheapest,
      brent: brent[0] ?? null,
      vs_brent_daily: vsBrent,
      passthrough,
    },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
