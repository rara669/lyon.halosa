// Spécification OpenAPI de l'API publique : servie brute sur /api/openapi.json
// et rendue lisible sur la page /architecture#api (une seule source de vérité).

const error503 = {
  description: "Base de données indisponible",
  content: {
    "application/json": {
      schema: { type: "object", properties: { error: { type: "string" } } },
    },
  },
};

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "Lyon Data — API publique",
    version: "1.0.0",
    description:
      "Données ouvertes de Lyon (Vélo'v, météo, qualité de l'air, TCL) collectées en continu, " +
      "transformées par dbt et servies en lecture seule. Gratuit, sans clé ; merci de ne pas " +
      "interroger plus d'une fois par minute. Licences des sources : voir le pied de page du site.",
  },
  servers: [{ url: "https://lyon-halosta.fr" }],
  paths: {
    "/api/live": {
      get: {
        summary: "Situation actuelle",
        description:
          "Météo (actuelle, 24 h, 7 jours), Vélo'v (totaux et stations), rames de métro et " +
          "funiculaire en circulation (railTrains : horaire GTFS projeté sur le tracé, position " +
          "estimée), TCL (état du réseau, alertes, prochains passages). Rafraîchi toutes les 2 à " +
          "15 min selon la source.",
        responses: { "200": { description: "Données live" }, "503": error503 },
      },
    },
    "/api/velov/forecast": {
      get: {
        summary: "Prévision Vélo'v à 1 h",
        description:
          "Vélos disponibles prévus dans une heure par station : situation actuelle + variation " +
          "habituelle de la station (même type de jour). Sans historique, has_history = false.",
        parameters: [
          {
            name: "station",
            in: "query",
            required: false,
            description: "Numéro de station (ex. 8011). Absent : toutes les stations ouvertes.",
            schema: { type: "integer" },
          },
        ],
        responses: {
          "200": {
            description: "Prévisions",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    generated_at: { type: "string", format: "date-time" },
                    stations: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          station_number: { type: "integer" },
                          station_name: { type: "string" },
                          available_bikes: { type: "integer" },
                          predicted_bikes_1h: { type: "number" },
                          usual_empty_probability_1h: { type: ["number", "null"] },
                          has_history: { type: "boolean" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          "400": { description: "Paramètre station invalide" },
          "404": { description: "Station inconnue ou fermée" },
          "503": error503,
        },
      },
    },
    "/api/tcl/vehicles": {
      get: {
        summary: "Véhicules TCL en circulation",
        description: "Position, ligne et retard courant (GTFS-RT), rafraîchi toutes les 2 min.",
        responses: { "200": { description: "Liste des véhicules" }, "503": error503 },
      },
    },
    "/api/tcl/network": {
      get: {
        summary: "Réseau TCL",
        description: "Tracés GeoJSON de toutes les lignes, arrêts et parcs relais (~500 Ko gzip).",
        responses: { "200": { description: "Réseau complet" }, "503": error503 },
      },
    },
    "/api/health": {
      get: {
        summary: "Santé de la plateforme",
        description: "200 si la base répond et que les données live ont moins de 30 min.",
        responses: {
          "200": { description: "Tout va bien" },
          "503": { description: "Base injoignable ou données en retard" },
        },
      },
    },
  },
} as const;

export type ApiEndpoint = {
  path: string;
  summary: string;
  description: string;
  params: { name: string; description: string }[];
};

/** Vue simplifiée de la spec pour l'affichage. */
export function listEndpoints(): ApiEndpoint[] {
  return Object.entries(openApiSpec.paths).map(([path, item]) => ({
    path,
    summary: item.get.summary,
    description: item.get.description,
    params:
      "parameters" in item.get
        ? item.get.parameters.map((p) => ({ name: p.name, description: p.description }))
        : [],
  }));
}
