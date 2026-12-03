import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { ownerLedger, settlementsFor } from "@/server/services/admin";
import { ownerBalance } from "@/server/services/owner";
import { db } from "@/server/db";
import { PageTitle } from "@/components/layout/DashboardNav";
import { SettlementForm } from "@/components/admin/SettlementForm";
import { Icon } from "@/components/ui/Icon";
import { date, money } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.payouts"), robots: { index: false } };
}

export default async function AdminOwnerPayoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requireAdminPage("payouts");
  const [o] = await db()`select id, full_name, company_name, phone from cx.users where id = ${id} and is_owner`;
  if (!o) notFound();
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const [ledger, bal, history] = await Promise.all([ownerLedger(id), ownerBalance(id), settlementsFor(id)]);
  const eligible = ledger.filter((l) => l.eligible && l.balance !== 0).map((l) => ({ id: l.booking_id as string, reference: l.reference as string, balance: l.balance as number, vehicle: l.vehicle_title as string, start: new Date(l.start_at).toISOString() }));
  return (
    <>
      <Link href="/admin/versements" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("admin.payouts")}</Link>
      <PageTitle title={o.company_name || o.full_name} subtitle={o.phone} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([["available", bal.available, "text-success"], ["commissionDue", bal.commission_due, "text-brand-700"], ["upcoming", bal.upcoming_payout, ""], ["upcomingCommissionDue", bal.upcoming_commission_due, ""]] as [string, number, string][]).map(([k, v, tone]) => (
          <div key={k} className="card p-4"><p className="text-xs font-bold uppercase tracking-wider text-subtle">{t(`adminPayouts.${k}`)}</p><p className={`mt-1 font-display text-xl font-extrabold ${tone}`}>{money(v, locale)}</p></div>
        ))}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <section className="card min-w-0 overflow-x-auto p-2">
          <table className="table-cx min-w-[640px]">
            <thead><tr><th>{t("revenuePage.reference")}</th><th>{t("revenuePage.total")}</th><th>{t("revenuePage.paidOnline")}</th><th>{t("revenuePage.commission")}</th><th>{t("revenuePage.balance")}</th></tr></thead>
            <tbody>
              {ledger.map((l) => (
                <tr key={l.booking_id}>
                  <td><Link href={`/admin/reservations/${l.booking_id}`} className="font-semibold text-brand-700 hover:underline">{l.reference}</Link><span className="block text-xs text-subtle">{date(l.start_at, locale)} · {t(`enums.bookingStatus.${l.status}`)}</span></td>
                  <td>{money(l.total_amount, locale)}<span className="block text-xs text-subtle">{t(`enums.paymentPlan.${l.payment_plan}`)}</span></td>
                  <td>{money(l.online_net, locale)}</td>
                  <td>{money(l.commission_amount, locale)}</td>
                  <td className={`font-bold ${l.balance < 0 ? "text-brand-700" : l.balance > 0 ? "text-success" : ""}`}>{money(l.balance, locale)}{!l.eligible && <span className="block text-xs font-normal text-subtle">{t("revenuePage.notYet")}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <SettlementForm ownerId={id} eligible={eligible} />
      </div>
      <h2 className="mb-3 mt-8 text-lg font-bold">{t("adminPayouts.history")}</h2>
      {history.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("adminPayouts.noHistory")}</p> : (
        <ul className="card divide-y divide-line text-sm">
          {history.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1"><strong>{t(`enums.direction.${s.direction}`)}</strong> · {t(`enums.settlementMethod.${s.method}`)} · {s.reference}<span className="block text-xs text-subtle">{date(s.settled_on, locale)} · {t("adminPayouts.by", { name: s.admin_name })}</span></span>
              <span className="font-bold">{money(s.amount, locale)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
