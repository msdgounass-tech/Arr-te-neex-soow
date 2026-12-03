import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { clsx } from "clsx";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { ticketDetail } from "@/server/services/social";
import { adminTicketReplyAction, setTicketStatusAction } from "../../actions";
import { TicketReply } from "@/components/account/TicketForms";
import { StatusForm } from "@/components/admin/Controls";
import { StatusChip } from "@/components/ui/StatusChip";
import { Icon } from "@/components/ui/Icon";
import { dateTime } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.support"), robots: { index: false } };
}

export default async function AdminTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requireAdminPage("support");
  const d = await ticketDetail(id, null);
  if (!d) notFound();
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  return (
    <>
      <Link href="/admin/assistance" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("admin.support")}</Link>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-[1.5rem] font-extrabold">{d.t.subject}</h1>
        <StatusChip status={d.t.status} label={t(`enums.ticketStatus.${d.t.status}`)} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <ol className="grid gap-3">
            {d.messages.map((m) => (
              <li key={m.id} className={clsx("rounded-2xl p-4", m.is_staff ? "border border-brand/30 bg-brand-50/60" : "card")}>
                <p className="text-xs font-bold text-muted">{m.full_name}{m.is_staff ? ` (${t("supportPage.staff")})` : ""} · {dateTime(m.created_at, locale)}</p>
                <p className="mt-1.5 whitespace-pre-line text-sm">{m.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6"><p className="mb-2 text-sm font-bold">{t("adminSupport.reply")}</p><TicketReply ticketId={id} action={adminTicketReplyAction} /></div>
        </div>
        <aside className="card grid h-fit gap-3 p-5 text-sm">
          <p><Link href={`/admin/utilisateurs/${d.t.user_id}`} className="font-bold text-brand-700 hover:underline">{d.t.full_name}</Link><br />{d.t.email}<br />{d.t.phone}</p>
          <p>{t(`enums.ticketCategory.${d.t.category}`)} · {t(`adminSupport.priority.${d.t.priority}`)}</p>
          {d.t.booking_id && <Link href={`/admin/reservations/${d.t.booking_id}`} className="font-semibold text-brand-700 hover:underline">{d.t.reference}</Link>}
          <p className="field-label mb-0">{t("adminSupport.setStatus")}</p>
          <StatusForm action={setTicketStatusAction.bind(null, id)} value={d.t.status} options={["open", "pending", "resolved", "closed"].map((s) => [s, t(`enums.ticketStatus.${s}`)])} buttonLabel={t("admin.save")} />
        </aside>
      </div>
    </>
  );
}
