import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { bookingDetail } from "@/server/services/bookings";
import { adminCancelAction } from "../../actions";
import { BookingView } from "@/components/booking/BookingView";
import { ReasonButton } from "@/components/admin/Controls";
import { Icon } from "@/components/ui/Icon";
import { money } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.bookings"), robots: { index: false } };
}

export default async function AdminBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireAdminPage("bookings");
  const b = await bookingDetail(id, { id: me.id, role: "admin" });
  if (!b) notFound();
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const canCancel = ["pending_payment", "confirmed", "in_progress"].includes(b.status);
  const p = b.cancellationPreview;
  return (
    <>
      <Link href="/admin/reservations" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("admin.bookings")}</Link>
      <BookingView b={b} role="admin" locale={locale} notice={
        <div className="flex flex-wrap gap-4 text-sm">
          <Link href={`/admin/utilisateurs/${b.client_id}`} className="font-semibold text-brand-700 hover:underline">{t("adminBookings.client")} : {b.client_name}</Link>
          <Link href={`/admin/utilisateurs/${b.owner_id}`} className="font-semibold text-brand-700 hover:underline">{t("adminBookings.owner")} : {b.owner_company || b.owner_full_name}</Link>
          <Link href={`/admin/annonces/${b.vehicle_id}`} className="font-semibold text-brand-700 hover:underline">{b.vehicle_title}</Link>
        </div>
      } actions={canCancel && (
        <ReasonButton action={adminCancelAction.bind(null, b.id)} label={t("adminBookings.cancelAdmin")} className="btn btn-outline btn-sm text-danger"
          hint={`${t("adminBookings.cancelAdminHint")}${p ? ` — ${t("bookingView.cancelPreview", { amount: money(p.refund_amount, locale), pct: p.refund_pct, policy: t(`enums.policy.${p.policy}`) })}` : ""}`}
          extra={{ label: t("adminBookings.refundOverride"), type: "number" }} />
      )} />
    </>
  );
}
