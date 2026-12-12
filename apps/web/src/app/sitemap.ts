import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

type Entry = {
  path: string;
  changeFrequency: "always" | "hourly" | "daily";
  priority: number;
};

// Pages publiques. Les données changent sans cesse, pas le contenu éditorial :
// pas de lastModified (il mentirait), une fréquence indicative par rubrique.
const PAGES: Entry[] = [
  { path: "/", changeFrequency: "always", priority: 1 },
  { path: "/en", changeFrequency: "daily", priority: 0.9 },
  { path: "/tcl", changeFrequency: "always", priority: 0.9 },
  { path: "/energie", changeFrequency: "hourly", priority: 0.8 },
  { path: "/historique", changeFrequency: "daily", priority: 0.7 },
  { path: "/historique/meteo", changeFrequency: "hourly", priority: 0.6 },
  { path: "/historique/air", changeFrequency: "hourly", priority: 0.6 },
  { path: "/historique/velov", changeFrequency: "hourly", priority: 0.6 },
  { path: "/historique/tcl", changeFrequency: "hourly", priority: 0.6 },
  { path: "/historique/evenements", changeFrequency: "daily", priority: 0.5 },
  { path: "/analyses", changeFrequency: "daily", priority: 0.8 },
  { path: "/analyses/jours-speciaux", changeFrequency: "daily", priority: 0.6 },
  { path: "/catalogue", changeFrequency: "daily", priority: 0.7 },
  { path: "/sante", changeFrequency: "hourly", priority: 0.7 },
  { path: "/architecture", changeFrequency: "daily", priority: 0.8 },
];

// Statique : généré au build avec SITE_URL.
export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map(({ path, changeFrequency, priority }) => ({
    url: `${SITE_URL}${path === "/" ? "" : path}`,
    changeFrequency,
    priority,
  }));
}
