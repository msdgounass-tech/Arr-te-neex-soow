import type { Metadata, Viewport } from "next";
import { Manrope, Sora } from "next/font/google";
import "./globals.css";
import { currentLocale } from "@/server/session";
import { HTML_LANG, clientMessagesFor, tr } from "@/i18n";
import { I18nProvider } from "@/i18n/client";
import { env } from "@/server/env";

const sora = Sora({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-sora", display: "swap" });
const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-manrope", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  return {
    metadataBase: new URL(env.siteUrl),
    title: { default: tr(locale, "meta.title"), template: "%s · CarExpress" },
    description: tr(locale, "meta.description"),
    applicationName: "CarExpress",
    openGraph: { siteName: "CarExpress", locale: HTML_LANG[locale], type: "website" },
    icons: { icon: "/icon.svg" },
  };
}

export const viewport: Viewport = { themeColor: "#FF5A1F", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await currentLocale();
  return (
    <html lang={HTML_LANG[locale]} className={`${sora.variable} ${manrope.variable}`}>
      <body className="min-h-dvh bg-white">
        <I18nProvider locale={locale} messages={clientMessagesFor(locale)}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
