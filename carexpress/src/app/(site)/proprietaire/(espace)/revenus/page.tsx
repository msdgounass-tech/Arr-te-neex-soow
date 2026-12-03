import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireOwnerPage } from "@/server/session";
import { tr } from "@/i18n";
import { ownerBalance, ownerLedgerRows, ownerSettlements } from "@/server/services/owner";
import { PageTitle } from "@/components/layout/DashboardNav";
import { StatusChip } from "@/components/ui/StatusChip";
import { date, money } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "revenuePage.title"), robots: { index: false } };
}

export default async function RevenuePage() {
  const user = await requireOwnerPage();
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const [bal, ledger, settlements] = await Promise.all([ownerBalance(user.id), ownerLedgerRows(user.id), ownerSettlements(user.id)]);
  const R = (k: string) => t(`revenuePage.${k}`);
  const tiles: [string, number, string?][] = [
    [t("ownerHome.available"), bal.available, "text-success"],
    [t("ownerHome.commissionDue"), bal.commission_due, bal.commission_due > 0 ? "text-brand-700" : undefined],
    [t("ownerHome.upcomingNet"), bal.upcoming],
    [R("paidOut"), bal.paid_out],
    [R("commissionPaid"), bal.commission_paid_by_owner],
    [t("ownerHome.grossRevenue"), bal.gross_revenue],
  ];
  return (
    <>
      <PageTitle title={R("title")} subtitle={R("subtitle")} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
        {tiles.map(([label, v, tone]) => (
          <div key={label} className="card min-w-0 p-4"><p className="text-xs font-bold uppercase tracking-wider text-subtle">{label}</p><p className={`mt-1.5 font-display text-lg font-extrabold sm:text-xl ${tone || ""}`}>{money(v, locale)}</p></div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-6">
          <section className="card min-w-0 p-5">
            <h2 className="text-base font-bold">{R("ledger")}</h2>
            {ledger.length === 0 ? <p className="mt-3 text-sm text-muted">{R("noLedger")}</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="table-cx min-w-[760px]">
                  <thead><tr><th>{R("reference")}</th><th>{R("total")}</th><th>{R("paidOnline")}</th><th>{R("commission")}</th><th>{R("net")}</th><th>{R("balance")}</th><th></th></tr></thead>
                  <tbody>
                    {ledger.map((l) => (
                      <tr key={l.booking_id}>
                        <td><Link href={`/proprietaire/reservations/${l.booking_id}`} className="font-semibold text-brand-700 hover:underline">{l.reference}</Link>
                          <span className="block max-w-[220px] truncate text-xs text-subtle">{l.vehicle_title} · {date(l.start_at, locale)}</span></td>
                        <td>{money(l.total_amount, locale)}<span className="block text-xs text-subtle">{t(`enums.paymentPlan.${l.payment_plan}`)}</span></td>
                        <td>{money(l.online_net, locale)}</td>
                        <td>− {money(l.commission_amount, locale)}</td>
                        <td>{money(l.owner_net, locale)}</td>
                        <td className={`font-bold ${l.balance < 0 ? "text-brand-700" : l.balance > 0 ? "text-success" : ""}`}>{money(l.balance, locale)}</td>
                        <td>{l.eligible ? <StatusChip status="approved" label={R("eligible")} /> : <StatusChip status={l.status} label={R("notYet")} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="card min-w-0 p-5">
            <h2 className="text-base font-bold">{R("settlements")}</h2>
            {settlements.length === 0 ? <p className="mt-3 text-sm text-muted">{R("noSettlements")}</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="table-cx min-w-[620px]">
                  <thead><tr><th>{R("date")}</th><th></th><th>{R("method")}</th><th>{R("amount")}</th><th>{R("bookings")}</th></tr></thead>
                  <tbody>
                    {settlements.map((s) => (
                      <tr key={s.id}>
                        <td>{date(s.settled_on, locale)}</td>
                        <td>{t(`enums.direction.${s.direction}`)}</td>
                        <td>{t(`enums.settlementMethod.${s.method}`)}<span className="block text-xs text-subtle">{s.reference}</span></td>
                        <td className="font-bold">{money(s.amount, locale)}</td>
                        <td className="text-xs">{(s.items as { reference: string; amount: number }[] | null)?.map((i) => `${i.reference} (${money(i.amount, locale)})`).join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
        <aside className="card h-fit p-5 text-sm">
          <h2 className="text-base font-bold">{R("howItWorks")}</h2>
          <ul className="mt-3 grid gap-3 text-muted">{["how1", "how2", "how3"].map((k) => <li key={k}>{R(k)}</li>)}</ul>
        </aside>
      </div>
    </>
  );
}
