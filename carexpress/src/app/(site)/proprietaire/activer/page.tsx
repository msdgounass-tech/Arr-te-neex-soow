import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { publicSettings } from "@/server/services/content";
import { ActivateOwnerForm } from "@/components/owner/ActivateOwnerForm";
import { Icon } from "@/components/ui/Icon";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "activatePage.title"), robots: { index: false } };
}

export default async function ActivateOwnerPage() {
  const user = await requireUserPage();
  if (user.isOwner) redirect("/proprietaire");
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, `activatePage.${k}`, v);
  const s = await publicSettings();
  return (
    <div className="container-cx grid gap-8 py-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:py-14">
      <div className="min-w-0">
        <p className="eyebrow">CarExpress</p>
        <h1 className="mt-2 text-[1.8rem] font-extrabold leading-tight sm:text-[2.3rem]">{t("title")}</h1>
        <p className="mt-3 max-w-2xl text-muted">{t("subtitle", { rate: Math.round(s.commissionRate * 1000) / 10 })}</p>
        <div className="mt-8"><ActivateOwnerForm /></div>
      </div>
      <aside className="card h-fit p-6">
        <h2 className="text-base font-bold">{t("steps")}</h2>
        <ol className="mt-4 grid gap-4 text-sm">
          {[1, 2, 3, 4].map((n) => (
            <li key={n} className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 font-bold text-brand-700">{n}</span><span className="pt-1">{t(`step${n}`)}</span></li>
          ))}
        </ol>
        <p className="mt-5 flex items-start gap-2 rounded-xl bg-surface p-3 text-xs text-muted"><Icon name="percent" size={16} className="mt-0.5 shrink-0 text-brand" /> {t("subtitle", { rate: Math.round(s.commissionRate * 1000) / 10 })}</p>
      </aside>
    </div>
  );
}
