import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Shoppy by MSD", short_name: "Shoppy", description: "Les boutiques du Sénégal au même endroit.",
    id: "/", start_url: "/?source=app", scope: "/", display: "standalone", categories: ["shopping"],
    background_color: "#ffffff", theme_color: "#F26B1D", lang: "fr",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
    shortcuts: [{ name: "Mon espace vendeur", url: "/vendeur" }, { name: "Shoppy AI", url: "/vendeur/ia" }, { name: "Explorer", url: "/explorer" }],
  };
}
