import { defineConfig, devices } from "@playwright/test";

// Tests de bout en bout : le site tourne contre une vraie base PostgreSQL
// (en CI : construite par `dbt build` + assets Dagster sur une base éphémère ;
// en local : la stack Docker Compose). BASE_URL permet de viser n'importe quelle
// instance, y compris la production.
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    // Navigateur déjà installé sur la machine (ex. /usr/bin/chromium) au lieu de
    // celui téléchargé par `npx playwright install`.
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
