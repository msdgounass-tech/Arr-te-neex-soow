import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { clsx } from "clsx";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { ticketDetail } from "@/server/services/social";
import { StatusChip } from "@/components/ui/StatusChip";
import { TicketReply } from "@/components/account/TicketForms";
import { Icon } from "@/components/ui/Icon";
import { dateTime } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "supportPage.title"), robots: { index: false } };
}

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await requireUserPage();
  const locale = await currentLocale();
  const d = await ticketDetail(id, user.id);
  if (!d) notFound();
  return (
    <>
      <Link href="/compte/assistance" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {tr(locale, "supportPage.title")}</Link>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-[1.5rem] font-extrabold">{d.t.subject}</h1>
        <StatusChip status={d.t.status} label={tr(locale, `enums.ticketStatus.${d.t.status}`)} />
      </div>
      <ol className="grid gap-3">
        {d.messages.map((m) => (
          <li key={m.id} className={clsx("rounded-2xl p-4", m.is_staff ? "border border-brand/30 bg-brand-50/60" : "card")}>
            <p className="text-xs font-bold text-muted">{m.is_staff ? tr(locale, "supportPage.staff") : m.full_name} · {dateTime(m.created_at, locale)}</p>
            <p className="mt-1.5 whitespace-pre-line text-sm">{m.body}</p>
          </li>
        ))}
      </ol>
      <div className="mt-6">{d.t.status === "closed" ? <p className="rounded-xl bg-surface p-4 text-sm">{tr(locale, "supportPage.closed")}</p> : <TicketReply ticketId={id} />}</div>
    </>
  );
}
