import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentLocale, currentUser } from "@/server/session";
import { tr } from "@/i18n";
import { LoginForm } from "@/components/auth/Forms";
import { safeNext } from "@/lib/safe-next";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "auth.loginTitle"), robots: { index: false } };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  const { suite } = await searchParams;
  const next = safeNext(suite);
  if (await currentUser()) redirect(next);
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  return (
    <>
      <h1 className="text-[2rem] font-extrabold">{t("auth.loginTitle")}</h1>
      <p className="mb-7 mt-1 text-muted">{t("auth.loginSubtitle")}</p>
      <LoginForm next={next} />
      <p className="mt-6 text-center text-sm text-muted">{t("auth.noAccount")} <Link href={`/inscription${suite ? `?suite=${encodeURIComponent(next)}` : ""}`} className="font-bold text-brand-700 hover:underline">{t("auth.signupTitle")}</Link></p>
    </>
  );
}
