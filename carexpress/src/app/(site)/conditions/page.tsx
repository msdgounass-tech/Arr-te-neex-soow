import type { Metadata } from "next";
import { currentLocale } from "@/server/session";
import { tr } from "@/i18n";
import { publicSettings } from "@/server/services/content";
import { LegalDocument } from "@/components/ui/LegalDocument";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "pages.legal.metaTitle") };
}

export default async function TermsPage() {
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, `pages.legal.${k}`, v);
  const s = await publicSettings();
  const p = s.platform;
  const identityComplete = !!(p.legalName && p.ninea && p.rccm && p.address);
  const rate = Math.round(s.commissionRate * 1000) / 10;
  return (
    <LegalDocument
      title={t("title")}
      notices={[t("draftNotice"), ...(identityComplete ? [] : [t("missingIdentity")])]}
      meta={identityComplete ? <p><strong>{t("operator")} :</strong> {p.legalName} · NINEA {p.ninea} · RCCM {p.rccm} · {p.address}</p> : null}
      sections={Array.from({ length: 12 }, (_, i) => ({ title: t(`s${i + 1}Title`), body: t(`s${i + 1}Body`, { rate }) }))}
    />
  );
}
