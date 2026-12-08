import { expect, test } from "@playwright/test";

// Chaque section de page qui ne peut pas lire la base affiche « Données
// momentanément indisponibles » (voir src/lib/db.ts). Sur une base saine, même
// vide, ce message ne doit JAMAIS apparaître : sa présence trahit une requête
// SQL cassée (colonne renommée, table absente, droit manquant…).
const UNAVAILABLE = /momentanément indisponibles/;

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
    const all = await request.get("/api/velov/forecast");
    expect(all.status()).toBe(200);
    expect(await all.json()).toHaveProperty("stations");
  });

  test("/api/live expose météo, air, Vélo'v, rames et TCL", async ({ request }) => {
    const live = await (await request.get("/api/live")).json();
    expect(Object.keys(live)).toEqual(
      expect.arrayContaining(["weather", "air", "velov", "railTrains", "tcl", "generatedAt"]),
    );
    expect(Array.isArray(live.railTrains)).toBe(true);
  });
});
