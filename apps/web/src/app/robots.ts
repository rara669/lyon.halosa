import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Statique : généré au build avec SITE_URL.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // JSON de l'API et documentation dbt (plusieurs Mo) : rien à indexer
      disallow: ["/api/", "/dbt-docs"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
