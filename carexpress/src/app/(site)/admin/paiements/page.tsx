import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { listPayments, listRefunds } from "@/server/services/admin";
import { integrations } from "@/server/env";
import { processRefundAction } from "../actions";
import { PageTitle } from "@/components/layout/DashboardNav";
import { PillTabs } from "@/components/admin/Tabs";
import { InlineInput, ReasonButton } from "@/components/admin/Controls";
import { StatusChip } from "@/components/ui/StatusChip";
import { ProviderLogo } from "@/components/ui/PaymentLogos";
import { dateTime, money } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.payments"), robots: { index: false } };
}

export default async function AdminPaymentsPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  await requireAdminPage("payments");
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const { onglet } = await searchParams;
  const tab = ["refunds", "payments", "mismatch"].includes(onglet || "") ? onglet! : "refunds";
  const integ = integrations();
  const anyProvider = integ.wave || integ.orange_money || integ.card;
  const refunds = tab === "refunds" ? await listRefunds("pending") : [];
  const payments = tab !== "refunds" ? (await listPayments({})).filter((p) => tab === "payments" || (p.needs_refund && p.failure_reason === "amount_mismatch")) : [];
  return (
    <>
      <PageTitle title={t("admin.payments")} subtitle={t("adminPayments.subtitle")} />
      {!anyProvider && <p className="mb-4 rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-700">{t("adminPayments.noProvider")}</p>}
      <PillTabs items={["refunds", "payments", "mismatch"].map((k) => ({ href: `?onglet=${k}`, label: t(`adminPayments.tabs.${k}`), active: tab === k }))} />
      {tab === "mismatch" && <p className="mb-4 text-sm text-muted">{t("adminPayments.mismatchHint")}</p>}

      {tab === "refunds" && (refunds.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p> : (
        <ul className="grid gap-4">
          {refunds.map((r) => (
            <li key={r.id} className="card grid min-w-0 gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="min-w-0 text-sm">
                <p className="font-display text-xl font-extrabold">{money(r.amount, locale)}</p>
                <p className="mt-1 font-semibold">{t(`enums.refundReason.${r.reason}`)}</p>
                <p className="text-muted"><Link href={`/admin/reservations/${r.booking_id}`} className="font-semibold text-brand-700 hover:underline">{r.reference}</Link> · {r.client_name} · {r.client_phone}</p>
                {r.provider && <p className="mt-1 flex items-center gap-2 text-muted"><ProviderLogo provider={r.provider} /> {r.payment_ref || "—"}</p>}
                <p className="text-xs text-subtle">{dateTime(r.created_at, locale)}</p>
              </div>
              <div className="grid content-start gap-3">
                <InlineInput action={processRefundAction.bind(null, r.id, true)} label={t("adminPayments.refundRef")} placeholder={t("adminPayments.refundRefPh")} buttonLabel={t("adminPayments.processed")} />
                <ReasonButton action={processRefundAction.bind(null, r.id, false)} label={t("adminPayments.failed")} className="btn btn-ghost btn-sm justify-self-start text-danger" />
              </div>
            </li>
          ))}
        </ul>
      ))}

      {tab !== "refunds" && (payments.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p> : (
        <div className="card overflow-x-auto p-2">
          <table className="table-cx min-w-[760px]">
            <thead><tr><th>{t("admin.date")}</th><th>{t("admin.reference")}</th><th>{t("adminPayments.provider")}</th><th>{t("adminPayments.kind")}</th><th>{t("admin.amount")}</th><th>{t("admin.status")}</th><th>{t("adminPayments.providerRef")}</th></tr></thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td>{dateTime(p.paid_at || p.created_at, locale)}</td>
                  <td><Link href={`/admin/reservations/${p.booking_id}`} className="font-semibold text-brand-700 hover:underline">{p.reference}</Link></td>
                  <td><ProviderLogo provider={p.provider} /></td>
                  <td>{t(`enums.paymentKind.${p.kind}`)}</td>
                  <td className="font-semibold">{money(p.amount, locale)}</td>
                  <td><StatusChip status={p.status} label={t(`enums.payment.${p.status}`)} />{p.needs_refund && <span className="ml-1 chip bg-danger-50 text-danger">!</span>}{p.failure_reason && <span className="block text-xs text-subtle">{p.failure_reason}</span>}</td>
                  <td className="text-xs">{p.provider_ref || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
