import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { clientBookings } from "@/server/services/bookings";
import { PageTitle } from "@/components/layout/DashboardNav";
import { BookingList } from "@/components/booking/BookingList";
import { EmptyState } from "@/components/ui/Section";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "bookingsPage.title") };
}

export default async function ClientBookingsPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const user = await requireUserPage();
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  const { onglet = "active" } = await searchParams;
  const all = await clientBookings(user.id);
  const groups = {
    active: all.filter((b) => ["pending_payment", "confirmed", "in_progress"].includes(b.status)).reverse(),
    past: all.filter((b) => b.status === "completed"),
    cancelled: all.filter((b) => ["cancelled", "expired"].includes(b.status)),
  };
  const tab = (onglet in groups ? onglet : "active") as keyof typeof groups;
  return (
    <>
      <PageTitle title={t("bookingsPage.title")} />
      <div className="mb-5 flex gap-1.5 overflow-x-auto" role="tablist">
        {(Object.keys(groups) as (keyof typeof groups)[]).map((k) => (
          <Link key={k} href={`?onglet=${k}`} role="tab" aria-selected={tab === k}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold ${tab === k ? "bg-ink text-white" : "bg-surface text-muted hover:text-ink"}`}>
            {t(`bookingsPage.tabs.${k}`)} <span className="opacity-60">{groups[k].length}</span>
          </Link>
        ))}
      </div>
      {groups[tab].length ? <BookingList items={groups[tab]} hrefBase="/compte/reservations" locale={locale} who="owner" />
        : <EmptyState icon="calendar" title={t("bookingsPage.empty")} action={<Link href="/voitures" className="btn btn-primary">{t("account.findCar")}</Link>} />}
    </>
  );
}
