import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { Alert, VerifyChannel } from "@/components/auth/Forms";
import { safeNext } from "@/lib/safe-next";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "auth.verifyTitle"), robots: { index: false } };
}

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  const { suite } = await searchParams;
  const next = safeNext(suite);
  const u = await requireUserPage(`/verification${suite ? `?suite=${encodeURIComponent(next)}` : ""}`);
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  const done = u.emailVerified && u.phoneVerified;
  return (
    <>
      <h1 className="text-[2rem] font-extrabold">{t("auth.verifyTitle")}</h1>
      <p className="mb-7 mt-1 text-muted">{t("auth.verifySubtitle")}</p>
      <div className="grid gap-3">
        <VerifyChannel purpose="email" target={u.email} verified={u.emailVerified} />
        <VerifyChannel purpose="phone" target={u.phone.replace(/^\+221(\d{2})(\d{3})(\d{2})(\d{2})$/, "+221 $1 $2 $3 $4")} verified={u.phoneVerified} />
      </div>
      <div className="mt-6 grid gap-3">
        {done && <Alert kind="success">{t("auth.allVerified")}</Alert>}
        <Link href={next} className={done ? "btn btn-primary btn-lg" : "btn btn-ghost text-muted"}>{done ? t("auth.continueToSite") : t("auth.skipForNow")}</Link>
      </div>
    </>
  );
}
