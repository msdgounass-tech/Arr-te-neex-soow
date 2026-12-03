import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireOwnerPage } from "@/server/session";
import { tr } from "@/i18n";
import { ownerBookings } from "@/server/services/bookings";
import { PageTitle } from "@/components/layout/DashboardNav";
import { BookingList } from "@/components/booking/BookingList";
import { EmptyState } from "@/components/ui/Section";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "ownerBookings.title"), robots: { index: false } };
}

export default async function OwnerBookingsPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const user = await requireOwnerPage();
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  const { onglet = "upcoming" } = await searchParams;
  const all = await ownerBookings(user.id);
  const groups = {
    upcoming: all.filter((b) => ["pending_payment", "confirmed"].includes(b.status)).reverse(),
    in_progress: all.filter((b) => b.status === "in_progress"),
    completed: all.filter((b) => b.status === "completed"),
    cancelled: all.filter((b) => b.status === "cancelled"),
  };
  const tab = (onglet in groups ? onglet : "upcoming") as keyof typeof groups;
  return (
    <>
      <PageTitle title={t("ownerBookings.title")} subtitle={t("ownerBookings.subtitle")} />
      <div className="mb-5 flex gap-1.5 overflow-x-auto" role="tablist">
        {(Object.keys(groups) as (keyof typeof groups)[]).map((k) => (
          <Link key={k} href={`?onglet=${k}`} role="tab" aria-selected={tab === k}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold ${tab === k ? "bg-ink text-white" : "bg-surface text-muted hover:text-ink"}`}>
            {t(`ownerBookings.tabs.${k}`)} <span className="opacity-60">{groups[k].length}</span>
          </Link>
        ))}
      </div>
      {groups[tab].length ? <BookingList items={groups[tab]} hrefBase="/proprietaire/reservations" locale={locale} who="client" showNet />
        : <EmptyState icon="calendar" title={t("ownerBookings.empty")} />}
    </>
  );
}
