import Link from "next/link";
import type { Metadata } from "next";
import { clsx } from "clsx";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { notifications } from "@/server/services/social";
import { PageTitle } from "@/components/layout/DashboardNav";
import { EmptyState } from "@/components/ui/Section";
import { MarkAllRead } from "@/components/account/MarkAllRead";
import { dateTime, money } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "notificationsPage.title") };
}

export default async function NotificationsPage() {
  const user = await requireUserPage();
  const locale = await currentLocale();
  const list = await notifications(user.id, 100);
  const hasUnread = list.some((n) => !n.read_at);
  const text = (type: string, data: Record<string, unknown>) => {
    const vars = Object.fromEntries(Object.entries(data || {}).map(([k, v]) => [k, k === "amount" && typeof v === "number" ? money(v, locale).replace(/\s?FCFA$/, "") : (v as string)]));
    const s = tr(locale, `notif.${type}`, vars as Record<string, string>);
    return s === `notif.${type}` ? type : s;
  };
  return (
    <>
      <PageTitle title={tr(locale, "notificationsPage.title")} actions={hasUnread ? <MarkAllRead label={tr(locale, "notificationsPage.markAll")} /> : null} />
      {list.length === 0 ? <EmptyState icon="bell" title={tr(locale, "notificationsPage.empty")} /> : (
        <ul className="card divide-y divide-line">
          {list.map((n) => {
            const body = (
              <div className="flex items-start gap-3 px-4 py-3.5">
                <span className={clsx("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", n.read_at ? "bg-line" : "bg-brand")} />
                <div className="min-w-0"><p className={clsx("text-sm", n.read_at ? "text-muted" : "font-semibold text-ink")}>{text(n.type, n.data)}</p><p className="mt-0.5 text-xs text-subtle">{dateTime(n.created_at, locale)}</p></div>
              </div>
            );
            return <li key={n.id}>{n.link ? <Link href={n.link} className="block hover:bg-surface">{body}</Link> : body}</li>;
          })}
        </ul>
      )}
    </>
  );
}
