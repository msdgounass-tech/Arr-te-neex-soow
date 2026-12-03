import type { Metadata } from "next";
import { currentLocale } from "@/server/session";
import { tr } from "@/i18n";
import { LegalDocument } from "@/components/ui/LegalDocument";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "pages.privacy.metaTitle") };
}

export default async function PrivacyPage() {
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, `pages.privacy.${k}`);
  return (
    <LegalDocument
      title={t("title")}
      notices={[t("draftNotice")]}
      sections={Array.from({ length: 7 }, (_, i) => ({ title: t(`s${i + 1}Title`), body: t(`s${i + 1}Body`) }))}
    />
  );
}
