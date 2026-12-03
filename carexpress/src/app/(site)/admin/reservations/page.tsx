import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { listBookingsAdmin } from "@/server/services/admin";
import { PageTitle } from "@/components/layout/DashboardNav";
import { PillTabs, SearchBar } from "@/components/admin/Tabs";
import { BookingList } from "@/components/booking/BookingList";

const STATUSES = ["pending_payment", "confirmed", "in_progress", "completed", "cancelled", "expired"];

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.bookings"), robots: { index: false } };
}

export default async function AdminBookingsPage({ searchParams }: { searchParams: Promise<{ q?: string; statut?: string }> }) {
  await requireAdminPage("bookings");
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  const sp = await searchParams;
  const status = STATUSES.includes(sp.statut || "") ? sp.statut : undefined;
  const rows = await listBookingsAdmin({ status, q: sp.q });
  const q = sp.q ? `&q=${encodeURIComponent(sp.q)}` : "";
  return (
    <>
      <PageTitle title={t("admin.bookings")} subtitle={t("adminBookings.subtitle")} />
      <SearchBar q={sp.q} placeholder={t("adminBookings.searchPh")} hidden={{ statut: status }} label={t("admin.search")} />
      <PillTabs items={[{ href: `?${q.slice(1)}`, label: t("admin.all"), active: !status }, ...STATUSES.map((s) => ({ href: `?statut=${s}${q}`, label: t(`enums.bookingStatus.${s}`), active: status === s }))]} />
      {rows.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p>
        : <BookingList items={rows.map((r) => ({ ...r, owner_name: `${r.client_name} → ${r.owner_name}` }))} hrefBase="/admin/reservations" locale={locale} who="owner" showNet />}
    </>
  );
}
