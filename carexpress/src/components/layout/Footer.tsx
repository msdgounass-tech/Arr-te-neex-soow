import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { currentLocale } from "@/server/session";
import { tr } from "@/i18n";
import { CATEGORIES } from "@/server/services/vehicles";
import { PaymentLogos } from "@/components/ui/PaymentLogos";

export async function Footer() {
  const l = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(l, k, v);
  const cities = [
    ["dakar", "Dakar"], ["aibd", "Aéroport AIBD"], ["saly", "Saly"], ["saint-louis", "Saint-Louis"], ["ziguinchor", "Ziguinchor"],
  ];
  return (
    <footer className="mt-24 bg-surface/60">
      <div className="cx-gradient-bar" aria-hidden="true" />
      <div className="container-cx grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted">{t("footer.about")}</p>
          <p className="mt-6 text-xs font-bold uppercase tracking-wider text-muted">{t("footer.payments")}</p>
          <PaymentLogos className="mt-3" cashLabel={t("footer.cash")} />
        </div>
        <FooterCol title={t("footer.explore")}>
          {CATEGORIES.map((c) => (
            <Link key={c} href={`/voitures?category=${c}`}>{t(`enums.category.${c}`)}</Link>
          ))}
        </FooterCol>
        <FooterCol title={t("home.citiesTitle")}>
          {cities.map(([slug, name]) => (
            <Link key={slug} href={`/voitures?city=${slug}`}>{name}</Link>
          ))}
        </FooterCol>
        <FooterCol title={t("footer.company")}>
          <Link href="/devenir-partenaire">{t("nav.becomeOwner")}</Link>
          <Link href="/aide">{t("footer.support")}</Link>
          <Link href="/conditions">{t("footer.legal")}</Link>
          <Link href="/confidentialite">{t("footer.privacy")}</Link>
        </FooterCol>
      </div>
      <div className="border-t border-line">
        <div className="container-cx flex flex-col gap-2 py-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>{t("footer.rights", { year: new Date().getFullYear() })}</p>
          <p>{t("footer.timezone")} · FCFA (XOF) · Sénégal</p>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="font-display text-sm font-bold text-ink">{title}</p>
      <div className="mt-4 grid gap-2.5 text-sm text-muted [&_a:hover]:text-ink">{children}</div>
    </div>
  );
}
