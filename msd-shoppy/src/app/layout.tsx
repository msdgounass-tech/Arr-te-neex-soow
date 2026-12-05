import type { Metadata, Viewport } from "next";
import "./globals.css";
import { RegisterSW } from "@/components/layout/RegisterSW";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name} — les boutiques du Sénégal au même endroit`, template: `%s · ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  appleWebApp: { capable: true, title: "Shoppy", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icon-192.png", type: "image/png", sizes: "192x192" }], apple: "/apple-touch-icon.png" },
  openGraph: { type: "website", siteName: SITE.name, locale: "fr_SN", title: SITE.name, description: SITE.description },
  twitter: { card: "summary_large_image" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className="min-h-dvh">
        {/* Active les apparitions au défilement si JavaScript s'exécute ; écran d'ouverture une fois par session */}
        <script dangerouslySetInnerHTML={{ __html: "var d=document.documentElement;d.dataset.js='';try{if(!sessionStorage.getItem('msd-splash')){sessionStorage.setItem('msd-splash','1');d.dataset.splash=''}}catch(e){}" }} />
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
