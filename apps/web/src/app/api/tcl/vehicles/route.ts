import { getTclVehicles } from "@/lib/queries";

// Véhicules en circulation (rafraîchi toutes les 2 min côté pipeline) : la carte
// TCL l'interroge régulièrement pour animer le réseau.
export async function GET() {
  const vehicles = await getTclVehicles();
  if (!vehicles) {
    return Response.json({ error: "Base de données indisponible" }, { status: 503 });
  }
  return Response.json(vehicles, { headers: { "Cache-Control": "no-store" } });
}
