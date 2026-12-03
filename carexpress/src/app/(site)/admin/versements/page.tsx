import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { ownersBalances, settlementsFor } from "@/server/services/admin";
import { PageTitle } from "@/components/layout/DashboardNav";
import { date, money } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.payouts"), robots: { index: false } };
}

export default async function AdminPayoutsPage() {
  await requireAdminPage("payouts");
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const [owners, history] = await Promise.all([ownersBalances(), settlementsFor()]);
  return (
    <>
      <PageTitle title={t("admin.payouts")} subtitle={t("adminPayouts.subtitle")} />
      <section className="card overflow-x-auto p-2">
        {owners.length === 0 ? <p className="p-4 text-sm text-muted">{t("admin.none")}</p> : (
          <table className="table-cx min-w-[700px]">
            <thead><tr><th>{t("adminPayouts.owner")}</th><th>{t("adminPayouts.available")}</th><th>{t("adminPayouts.commissionDue")}</th><th>{t("adminPayouts.upcoming")}</th><th>{t("adminPayouts.commissions")}</th><th></th></tr></thead>
            <tbody>
              {owners.map((o) => (
                <tr key={o.id}>
                  <td><span className="font-semibold">{o.company_name || o.full_name}</span><span className="block text-xs text-subtle">{o.phone}</span></td>
                  <td className={`font-bold ${o.available > 0 ? "text-success" : ""}`}>{money(o.available, locale)}</td>
                  <td className={`font-bold ${o.commission_due > 0 ? "text-brand-700" : ""}`}>{money(o.commission_due, locale)}</td>
                  <td>{money(o.upcoming_payout, locale)}{o.upcoming_commission_due > 0 && <span className="block text-xs text-subtle">{t("adminPayouts.upcomingCommission", { amount: money(o.upcoming_commission_due, locale) })}</span>}</td>
                  <td>{money(o.commissions, locale)}</td>
                  <td><Link href={`/admin/versements/${o.id}`} className="btn btn-outline btn-sm" aria-label={`${t("adminPayouts.detail")} ${o.company_name || o.full_name}`}>{t("adminPayouts.detail")}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <h2 className="mb-3 mt-8 text-lg font-bold">{t("adminPayouts.history")}</h2>
      <section className="card overflow-x-auto p-2">
        {history.length === 0 ? <p className="p-4 text-sm text-muted">{t("adminPayouts.noHistory")}</p> : (
          <table className="table-cx min-w-[760px]">
            <thead><tr><th>{t("admin.date")}</th><th>{t("adminPayouts.owner")}</th><th>{t("adminPayouts.direction")}</th><th>{t("adminPayouts.method")}</th><th>{t("admin.amount")}</th><th>{t("admin.reference")}</th></tr></thead>
            <tbody>
              {history.map((s) => (
                <tr key={s.id}>
                  <td>{date(s.settled_on, locale)}<span className="block text-xs text-subtle">{t("adminPayouts.by", { name: s.admin_name })}</span></td>
                  <td>{s.company_name || s.full_name}</td>
                  <td>{t(`enums.direction.${s.direction}`)}</td>
                  <td>{t(`enums.settlementMethod.${s.method}`)}</td>
                  <td className="font-bold">{money(s.amount, locale)}</td>
                  <td className="text-xs">{s.reference}<span className="block text-subtle">{(s.items as { reference: string }[] | null)?.map((i) => i.reference).join(", ")}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
