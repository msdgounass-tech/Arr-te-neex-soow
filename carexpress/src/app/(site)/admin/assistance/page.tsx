import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { listTickets } from "@/server/services/admin";
import { PageTitle } from "@/components/layout/DashboardNav";
import { PillTabs } from "@/components/admin/Tabs";
import { StatusChip } from "@/components/ui/StatusChip";
import { dateTime } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.support"), robots: { index: false } };
}

export default async function AdminSupportPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  await requireAdminPage("support");
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const { onglet } = await searchParams;
  const tab = ["resolved", "closed"].includes(onglet || "") ? onglet! : "active";
  const rows = await listTickets(tab === "active" ? undefined : tab);
  return (
    <>
      <PageTitle title={t("admin.support")} subtitle={t("adminSupport.subtitle")} />
      <PillTabs items={["active", "resolved", "closed"].map((k) => ({ href: `?onglet=${k}`, label: t(`adminSupport.tabs.${k}`), active: tab === k }))} />
      {rows.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p> : (
        <ul className="card divide-y divide-line">
          {rows.map((k) => (
            <li key={k.id}><Link href={`/admin/assistance/${k.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface/60">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{k.subject}</p>
                <p className="text-sm text-muted">{k.full_name} · {t(`enums.ticketCategory.${k.category}`)}{k.reference ? ` · ${k.reference}` : ""} · {t("adminSupport.messages", { n: k.messages })}</p>
                <p className="text-xs text-subtle">{dateTime(k.updated_at, locale)}</p>
              </div>
              {k.priority === "high" && <span className="chip bg-danger-50 text-danger">{t("adminSupport.priority.high")}</span>}
              <StatusChip status={k.status} label={t(`enums.ticketStatus.${k.status}`)} />
            </Link></li>
          ))}
        </ul>
      )}
    </>
  );
}
