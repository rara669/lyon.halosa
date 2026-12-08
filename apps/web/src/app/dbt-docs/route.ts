import { getDbtDocs } from "@/lib/queries";

// Documentation dbt (lignage, colonnes, tests, SQL compilé), générée chaque
// nuit par Dagster (`dbt docs generate --static`) et rangée dans ops.dbt_docs.
export async function GET() {
  const docs = await getDbtDocs();
  if (!docs) {
    return new Response(
      "Documentation dbt pas encore générée (asset Dagster ops/dbt_docs, chaque nuit).",
      { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  }
  return new Response(docs.html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "Last-Modified": new Date(docs.generated_at).toUTCString(),
    },
  });
}
