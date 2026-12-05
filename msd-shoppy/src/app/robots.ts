import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/compte", "/vendeur", "/commande", "/panier", "/notifications", "/api", "/admin", "/messages", "/reclamations",
      "/favoris", "/suivi", "/comparer", "/connexion", "/inscription", "/mot-de-passe-oublie", "/nouveau-mot-de-passe", "/auth", "/hors-ligne"] }],
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
