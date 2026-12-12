// URL publique du site (sans « / » final) : metadataBase, sitemap, robots.txt,
// spec OpenAPI. Lue au build (les pages et routes qui l'utilisent sont
// prérendues) : l'image Docker la reçoit en argument de build (infra/).
export const SITE_URL = (process.env.SITE_URL || "https://lyon-dashboard.halosta.fr").replace(
  /\/+$/,
  "",
);

export const SITE_NAME = "Lyon Data";

export const SITE_DESCRIPTION =
  "Plateforme de données sur Lyon : TCL, Vélo'v, météo, qualité de l'air et vie nocturne, collectées en continu, historisées et analysées.";
