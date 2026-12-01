import type { NextConfig } from "next";

const supabaseHost = (() => {
  try { return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : undefined; } catch { return undefined; }
})();

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-site" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  // Politique de contenu : scripts, styles, images et connexions limités au site et à Supabase.
  // « unsafe-inline » reste nécessaire aux scripts d'amorçage de Next.js (pas de nonce sur les pages mises en cache).
  { key: "Content-Security-Policy", value: [
    "default-src 'self'",
    // Captcha Cloudflare Turnstile (actif seulement si NEXT_PUBLIC_TURNSTILE_SITE_KEY est renseignée).
    "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://*.supabase.co${supabaseHost ? ` https://${supabaseHost}` : ""}`,
    "font-src 'self' data:",
    `connect-src 'self' https://challenges.cloudflare.com https://*.supabase.co wss://*.supabase.co${supabaseHost ? ` https://${supabaseHost} wss://${supabaseHost}` : ""}`,
    "media-src 'self' blob:", "worker-src 'self'", "manifest-src 'self'",
    // Vidéos de Shoppy Learning (intégrations YouTube sans cookie et Vimeo uniquement).
    "frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://challenges.cloudflare.com",
    "frame-ancestors 'self'", "form-action 'self'", "base-uri 'self'", "object-src 'none'", "upgrade-insecure-requests",
  ].join("; ") },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Métadonnées (manifeste, icônes, titre) toujours écrites dans <head> : en mode « flux », Next les plaçait parfois
  // dans <body>, ce qui provoquait une erreur d'hydratation React (#418) au hasard du réseau.
  htmlLimitedBots: /.*/,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
      ...(supabaseHost ? [{ protocol: "https" as const, hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }] : []),
    ],
  },
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  async headers() { return [{ source: "/:path*", headers: securityHeaders }]; },
};

export default nextConfig;
