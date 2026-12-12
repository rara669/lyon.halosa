import { getHealth } from "@/lib/queries";

// Sonde de santé : utilisée par le déploiement continu (smoke test après mise
// en production) et par n'importe quel moniteur d'uptime externe.
// 200 = base joignable et données live récentes ; 503 sinon.
const MAX_AGE_S = 30 * 60;

export async function GET() {
  const health = await getHealth();
  if (!health) {
    return Response.json(
      { status: "error", database: "unreachable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const fresh =
    health.velov_age_s !== null &&
    health.velov_age_s < MAX_AGE_S &&
    health.weather_age_s !== null &&
    health.weather_age_s < MAX_AGE_S;
  return Response.json(
    { status: fresh ? "ok" : "stale", database: "ok", ...health },
    { status: fresh ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
