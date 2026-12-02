import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentLocale, currentUser } from "@/server/session";
import { tr } from "@/i18n";
import { SignupForm } from "@/components/auth/Forms";
import { safeNext } from "@/lib/safe-next";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "auth.signupTitle"), robots: { index: false } };
}

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ suite?: string; profil?: string }> }) {
  const { suite, profil } = await searchParams;
  if (await currentUser()) redirect(safeNext(suite));
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  return (
    <>
      <h1 className="text-[2rem] font-extrabold">{t("auth.signupTitle")}</h1>
      <p className="mb-7 mt-1 text-muted">{t("auth.signupSubtitle")}</p>
      <SignupForm next={suite ? safeNext(suite) : undefined} owner={profil === "proprietaire"} />
      <p className="mt-6 text-center text-sm text-muted">{t("auth.haveAccount")} <Link href={`/connexion${suite ? `?suite=${encodeURIComponent(safeNext(suite))}` : ""}`} className="font-bold text-brand-700 hover:underline">{t("auth.submitLogin")}</Link></p>
    </>
  );
}
