import type { Metadata } from "next";
import { currentLocale } from "@/server/session";
import { tr } from "@/i18n";
import { ResetForm } from "@/components/auth/Forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "auth.resetTitle"), robots: { index: false } };
}

export default async function ResetPage() {
  const locale = await currentLocale();
  return (
    <>
      <h1 className="text-[2rem] font-extrabold">{tr(locale, "auth.resetTitle")}</h1>
      <p className="mb-7 mt-1 text-muted">{tr(locale, "auth.resetSubtitle")}</p>
      <ResetForm />
    </>
  );
}
