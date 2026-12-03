import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { bookingDetail } from "@/server/services/bookings";
import { integrations } from "@/server/env";
import { BookingView } from "@/components/booking/BookingView";
import { CancelButton, IncidentButton, MessageButton, PayButton, ReviewForm } from "@/components/booking/BookingActions";
import { Icon } from "@/components/ui/Icon";
import { money, shortDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "account.bookings"), robots: { index: false } };
}

export default async function ClientBookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nouvelle?: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await requireUserPage();
  const b = await bookingDetail(id, { id: user.id, role: "client" });
  if (!b) notFound();
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const { nouvelle } = await searchParams;
  const integ = integrations();
  const providers = (["wave", "orange_money", "card"] as const).filter((p) => integ[p]);

  const canCancel = ["pending_payment", "confirmed"].includes(b.status) && new Date(b.start_at) > new Date();
  const needPay = b.status === "pending_payment" && b.payment_plan !== "cash";
  const needBalance = b.payment_status === "deposit_paid" && ["confirmed", "in_progress"].includes(b.status);
  const canIncident = ["confirmed", "in_progress", "completed"].includes(b.status);

  const notices = (
    <div className="grid gap-3">
      {nouvelle && <p className="flex items-center gap-2 rounded-xl bg-success-50 px-4 py-3 text-sm font-semibold text-success"><Icon name="checkCircle" size={18} /> {t("bookingView.newBooking")}</p>}
      {b.payment_plan === "cash" && b.payment_status === "cash_pending" && b.status === "confirmed" && (
        <p className="rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-700">{t("bookingView.cashInfo", { amount: money(b.total_amount, locale) })}</p>
      )}
      {needPay && b.hold_expires_at && <p className="rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-700">{t("bookingView.holdInfo", { time: shortDateTime(b.hold_expires_at, locale) })}</p>}
      {b.refunds.some((r) => r.status === "pending") && <p className="rounded-xl bg-surface px-4 py-3 text-sm font-semibold">{t("bookingView.refundPending")}</p>}
    </div>
  );

  return (
    <>
      <Link href="/compte/reservations" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("bookingsPage.title")}</Link>
      <BookingView b={b} role="client" locale={locale} notice={notices} actions={
        <>
          {needPay && <PayButton bookingId={b.id} kind={b.payment_plan === "deposit" ? "deposit" : "full"} amount={b.amount_due_now} providers={providers} />}
          {needBalance && <PayButton bookingId={b.id} kind="balance" amount={b.total_amount - b.amount_paid_online} providers={providers} />}
          <MessageButton bookingId={b.id} label={t("bookingView.messageOwner")} />
          {canIncident && <IncidentButton bookingId={b.id} />}
          {canCancel && <CancelButton bookingId={b.id} role="client" preview={b.cancellationPreview} />}
        </>
      } />
      {b.status === "completed" && (
        <div className="mt-6">{b.reviewed ? <p className="rounded-xl bg-surface px-4 py-3 text-sm font-semibold">{t("bookingView.reviewed")}</p> : <ReviewForm bookingId={b.id} />}</div>
      )}
    </>
  );
}
