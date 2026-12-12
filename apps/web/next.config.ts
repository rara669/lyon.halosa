import type { NextConfig } from "next";

/**
 * En-têtes de sécurité de base, sur toutes les réponses.
 *
 * La CSP se limite volontairement aux directives qui ne dépendent pas des
 * scripts : Next injecte des scripts inline (flux RSC) et React des attributs
 * `style`, donc `script-src` / `style-src` exigeraient soit 'unsafe-inline'
 * (protection illusoire), soit un nonce par requête, qui rendrait chaque page
 * dynamique et supprimerait le prérendu partiel (cacheComponents).
 */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  // anti-clickjacking : X-Frame-Options pour les vieux navigateurs, frame-ancestors sinon
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
];

const nextConfig: NextConfig = {
  // Produit .next/standalone : un serveur Node minimal, sans node_modules
  // complet → image Docker légère (important sur un VPS de 2 Go).
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
