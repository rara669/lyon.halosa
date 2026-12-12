import { expect, test } from "@playwright/test";

// Chaque section de page qui ne peut pas lire la base affiche « Données
// momentanément indisponibles » (voir src/lib/db.ts). Sur une base saine, même
// vide, ce message ne doit JAMAIS apparaître : sa présence trahit une requête
// SQL cassée (colonne renommée, table absente, droit manquant…).
// La page anglaise /en a son propre message : « The database is not answering ».
const UNAVAILABLE = /momentanément indisponibles|database is not answering/;

const PAGES = [
  { path: "/", heading: "Lyon, en ce moment" },
  { path: "/tcl", heading: "Le réseau TCL à la loupe" },
  { path: "/historique", heading: "Ce que les données racontent dans le temps" },
  { path: "/historique/meteo", heading: "Un an de météo à Lyon" },
  { path: "/historique/velov", heading: "Le pouls du réseau Vélo'v" },
  { path: "/historique/tcl", heading: "Les perturbations du réseau TCL" },
  { path: "/historique/air", heading: "La qualité de l'air à Lyon, heure par heure" },
  { path: "/historique/evenements", heading: "L'agenda lyonnais en chiffres" },
  { path: "/analyses", heading: "Croiser les sources pour comprendre la ville" },
  { path: "/analyses/jours-speciaux", heading: "Quand la ville sort de ses habitudes" },
  { path: "/catalogue", heading: "Où sont stockées les données" },
  { path: "/sante", heading: "Santé des pipelines" },
  { path: "/architecture", heading: "Architecture de la plateforme" },
  { path: "/en", heading: "Lyon Data, in two minutes" },
  { path: "/energie", heading: "L'énergie à Lyon" },
];

for (const { path, heading } of PAGES) {
  test(`page ${path} : s'affiche, lit la base, sans erreur JS`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    const response = await page.goto(path);
    expect(response?.status(), `statut HTTP de ${path}`).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    // attendre la fin du streaming des sections (Suspense)
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText(UNAVAILABLE)).toHaveCount(0);
    expect(errors, "erreurs JavaScript dans la page").toEqual([]);
  });
}

test("la navigation principale mène à chaque rubrique", async ({ page, isMobile }) => {
  test.skip(isMobile, "menu identique, testé une fois");
  await page.goto("/");
  await page.getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "Architecture" })
    .click();
  await expect(page).toHaveURL(/\/architecture$/);
  await expect(page.getByRole("link", { name: "Architecture" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test.describe("API publique", () => {
  test.skip(({ isMobile }) => isMobile, "pas de rendu : une seule exécution suffit");

  test("/api/health répond en JSON", async ({ request }) => {
    const res = await request.get("/api/health");
    // 503 « stale » est légitime sur une base vide (CI) ; la base doit répondre.
    expect([200, 503]).toContain(res.status());
    expect(await res.json()).toMatchObject({ database: "ok" });
  });

  test("/api/openapi.json décrit chaque route documentée", async ({ request }) => {
    const spec = await (await request.get("/api/openapi.json")).json();
    expect(spec.openapi).toMatch(/^3\./);
    for (const path of Object.keys(spec.paths)) {
      const res = await request.get(path);
      // /api/health renvoie 503 « stale » sur une base sans données live (CI) : voulu.
      if (path === "/api/health") expect([200, 503]).toContain(res.status());
      else expect(res.status(), `GET ${path}`).toBeLessThan(500);
    }
  });

  test("/api/velov/forecast valide ses paramètres", async ({ request }) => {
    expect((await request.get("/api/velov/forecast?station=abc")).status()).toBe(400);
    expect((await request.get("/api/velov/forecast?station=1e20")).status()).toBe(400);
    expect((await request.get("/api/velov/forecast?station=")).status()).toBe(400);
    const all = await request.get("/api/velov/forecast");
    expect(all.status()).toBe(200);
    expect(await all.json()).toHaveProperty("stations");
  });

  test("/api/energy/power valide ses paramètres et expose le mix", async ({ request }) => {
    for (const bad of ["abc", "0", "169", "2.5"]) {
      expect((await request.get(`/api/energy/power?hours=${bad}`)).status(), bad).toBe(400);
    }
    const res = await request.get("/api/energy/power?hours=24");
    expect(res.status()).toBe(200);
    const body = await res.json();
    // base vide (CI) : live = null et listes vides, mais la forme est garantie
    expect(Object.keys(body)).toEqual(expect.arrayContaining(["live", "quarter_hours", "daily"]));
    expect(Array.isArray(body.quarter_hours)).toBe(true);
  });

  test("/api/energy/fuel valide ses paramètres et expose prix et Brent", async ({ request }) => {
    expect((await request.get("/api/energy/fuel?fuel=kerosene")).status()).toBe(400);
    const res = await request.get("/api/energy/fuel?fuel=gazole");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(
      expect.arrayContaining(["fuels", "cheapest", "brent", "vs_brent_daily", "passthrough"]),
    );
    expect(body.cheapest.every((s: { fuel_code: string }) => s.fuel_code === "gazole")).toBe(true);
  });

  test("/api/live expose météo, air, Vélo'v, rames et TCL", async ({ request }) => {
    const live = await (await request.get("/api/live")).json();
    expect(Object.keys(live)).toEqual(
      expect.arrayContaining(["weather", "air", "velov", "railTrains", "tcl", "generatedAt"]),
    );
    expect(Array.isArray(live.railTrains)).toBe(true);
  });
});

test.describe("Robustesse du site", () => {
  test.skip(({ isMobile }) => isMobile, "pas de mise en page : une seule exécution suffit");

  test("une adresse inconnue renvoie la page 404 du site", async ({ page }) => {
    const response = await page.goto("/cette-page-n-existe-pas");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Voie inconnue");
    await expect(page.getByRole("navigation", { name: "Correspondances" })).toBeVisible();
  });

  test("robots.txt et sitemap.xml pointent vers le site", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toMatch(/^Sitemap: https?:\/\/.+\/sitemap\.xml$/m);
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain("/architecture</loc>");
  });

  test("en-têtes de sécurité sur les pages", async ({ request }) => {
    const headers = (await request.get("/historique")).headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-powered-by"]).toBeUndefined();
  });
});
