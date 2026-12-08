import { openApiSpec } from "@/lib/openapi";

// Spécification OpenAPI 3.1 de l'API publique (statique : prérendue au build).
export function GET() {
  return Response.json(openApiSpec);
}
