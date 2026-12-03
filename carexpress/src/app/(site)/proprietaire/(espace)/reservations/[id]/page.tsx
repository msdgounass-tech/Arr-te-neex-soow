import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentLocale, requireOwnerPage } from "@/server/session";
import { tr } from "@/i18n";
import { bookingDetail } from "@/server/services/bookings";
import { BookingView } from "@/components/booking/BookingView";
import { CancelButton, MessageButton, IncidentButton } from "@/components/booking/BookingActions";
import { DeclareCashButton, HandoverButton } from "@/components/owner/OwnerBookingActions";
import { Icon } from "@/components/ui/Icon";
import { dateTime, money } from "@/lib/format";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "ownerBookings.title"), robots: { index: false } };
}

export default async function OwnerBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await requireOwnerPage();
  const b = await bookingDetail(id, { id: user.id, role: "owner" });
  if (!b) notFound();
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);

  const active = ["confirmed", "in_progress", "completed"].includes(b.status);
  const cashExpected = b.payment_status === "cash_pending" ? b.total_amount : b.payment_status === "deposit_paid" ? b.total_amount - b.amount_paid_online : 0;
  const canDeclare = active && cashExpected > 0;
  const canPickup = b.status === "confirmed" && new Date(b.start_at).getTime() - Date.now() <= 12 * 3600_000;
  const canCancel = b.status === "confirmed" && new Date(b.start_at) > new Date();

  const notice = (
    <div className="grid gap-3">
      {canDeclare && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-50 px-4 py-3">
          <p className="text-sm font-semibold text-brand-700">{b.payment_status === "cash_pending" ? t("ownerBookings.cashDue", { amount: money(cashExpected, locale) }) : t("ownerBookings.balanceCash", { amount: money(cashExpected, locale) })}</p>
          <DeclareCashButton bookingId={b.id} expected={cashExpected} />
        </div>
      )}
      {b.cash_declared_at && (
        <p className="rounded-xl bg-surface px-4 py-3 text-sm font-semibold">{t("ownerBookings.cashDeclared", { date: dateTime(b.cash_declared_at, locale), commission: money(b.commission_amount, locale) })}</p>
      )}
      {b.status === "confirmed" && !canPickup && <p className="text-sm text-muted">{t("ownerBookings.pickedUpHint")}</p>}
    </div>
  );

  return (
    <>
      <Link href="/proprietaire/reservations" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("ownerBookings.title")}</Link>
      <BookingView b={b} role="owner" locale={locale} notice={notice} actions={
        <>
          {canPickup && <HandoverButton bookingId={b.id} kind="pickup" />}
          {b.status === "in_progress" && <HandoverButton bookingId={b.id} kind="return" />}
          <MessageButton bookingId={b.id} label={t("bookingView.messageClient")} />
          {active && <IncidentButton bookingId={b.id} />}
          {canCancel && <CancelButton bookingId={b.id} role="owner" preview={b.cancellationPreview} />}
        </>
      } />
    </>
  );
}
