import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { db } from "@/server/db";
import { userTickets } from "@/server/services/social";
import { PageTitle } from "@/components/layout/DashboardNav";
import { StatusChip } from "@/components/ui/StatusChip";
import { NewTicketForm } from "@/components/account/TicketForms";
import { Icon } from "@/components/ui/Icon";
import { shortDateTime } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "supportPage.title") };
}

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ reservation?: string }> }) {
  const user = await requireUserPage();
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  const { reservation } = await searchParams;
  const [tickets, bookings] = await Promise.all([
    userTickets(user.id),
    db()`select id, reference from cx.bookings where client_id = ${user.id} or owner_id = ${user.id} order by created_at desc limit 30`,
  ]);
  return (
    <>
      <PageTitle title={t("supportPage.title")} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <section>
          {tickets.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("supportPage.empty")}</p> : (
            <ul className="card divide-y divide-line">
              {tickets.map((k) => (
                <li key={k.id}>
                  <Link href={`/compte/assistance/${k.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-surface">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{k.subject}</p>
                      <p className="text-xs text-subtle">{tr(locale, `enums.ticketCategory.${k.category}`)}{k.reference ? ` · ${k.reference}` : ""} · {shortDateTime(k.updated_at, locale)}</p>
                    </div>
                    <StatusChip status={k.status} label={tr(locale, `enums.ticketStatus.${k.status}`)} />
                    <Icon name="chevronRight" size={16} className="text-subtle" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <NewTicketForm bookings={bookings.map((b) => ({ id: b.id, reference: b.reference }))} defaultBooking={bookings.some((b) => b.id === reservation) ? reservation : undefined} />
      </div>
    </>
  );
}
