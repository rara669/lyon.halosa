// Spécification OpenAPI de l'API publique : servie brute sur /api/openapi.json
// et rendue lisible sur la page /architecture#api (une seule source de vérité).
import { SITE_URL } from "./site";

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
  servers: [{ url: SITE_URL }],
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
    "/api/energy/power": {
      get: {
        summary: "Mix électrique régional",
        description:
          "Auvergne-Rhône-Alpes (RTE éCO2mix temps réel) : dernier quart d'heure mesuré (live : " +
          "consommation, production par filière, échanges, parts bas carbone et renouvelable, " +
          "taux de CO2 national RTE et intensité régionale estimée), les quarts d'heure des " +
          "dernières heures et les 30 derniers jours. live = null tant qu'aucune mesure n'est collectée.",
        parameters: [
          {
            name: "hours",
            in: "query",
            required: false,
            description: "Profondeur de l'historique au quart d'heure, de 1 à 168 heures (48 par défaut).",
            schema: { type: "integer", minimum: 1, maximum: 168, default: 48 },
          },
        ],
        responses: {
          "200": {
            description: "Mix électrique",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    generated_at: { type: "string", format: "date-time" },
                    region: { type: "string" },
                    live: {
                      type: ["object", "null"],
                      properties: {
                        measured_at: { type: "string", format: "date-time" },
                        consumption_mw: { type: "number" },
                        production_mw: { type: "number" },
                        exchanges_mw: { type: ["number", "null"] },
                        low_carbon_share: { type: ["number", "null"] },
                        estimated_co2_g_per_kwh: { type: ["number", "null"] },
                        national_co2_g_per_kwh: { type: ["number", "null"] },
                      },
                    },
                    quarter_hours: { type: "array", items: { type: "object" } },
                    daily: { type: "array", items: { type: "object" } },
                  },
                },
              },
            },
          },
          "400": { description: "Paramètre hours invalide" },
          "503": error503,
        },
      },
    },
    "/api/energy/fuel": {
      get: {
        summary: "Carburants à Lyon face au Brent",
        description:
          "Prix à la pompe dans la Métropole de Lyon (flux instantané officiel, prix de moins de " +
          "7 jours) : médiane, min et max par carburant, stations les moins chères avec l'heure " +
          "de leur dernier prix, comparaison quotidienne au Brent en €/L (EIA, taux BCE) et " +
          "transmission des variations hebdomadaires du brut à la pompe (décalage 0 à 3 semaines).",
        parameters: [
          {
            name: "fuel",
            in: "query",
            required: false,
            description: "Un seul carburant : gazole, e10, sp98, sp95, e85 ou gplc. Absent : tous.",
            schema: { type: "string", enum: ["gazole", "e10", "sp98", "sp95", "e85", "gplc"] },
          },
        ],
        responses: {
          "200": {
            description: "Prix et comparaison au brut",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    generated_at: { type: "string", format: "date-time" },
                    fuels: { type: "array", items: { type: "object" } },
                    cheapest: { type: "array", items: { type: "object" } },
                    brent: { type: ["object", "null"] },
                    vs_brent_daily: { type: "array", items: { type: "object" } },
                    passthrough: { type: "array", items: { type: "object" } },
                  },
                },
              },
            },
          },
          "400": { description: "Paramètre fuel invalide" },
          "503": error503,
        },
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
