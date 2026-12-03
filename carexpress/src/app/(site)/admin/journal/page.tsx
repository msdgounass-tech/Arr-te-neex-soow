import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { auditLog } from "@/server/services/admin";
import { PageTitle } from "@/components/layout/DashboardNav";
import { SearchBar } from "@/components/admin/Tabs";
import { dateTime } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.audit"), robots: { index: false } };
}

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireAdminPage("settings");
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const rows = await auditLog({ q: sp.q?.trim(), page });
  return (
    <>
      <PageTitle title={t("admin.audit")} subtitle={t("adminAudit.subtitle")} />
      <SearchBar q={sp.q} placeholder={`${t("adminAudit.action")}, ID…`} label={t("admin.search")} />
      <div className="card overflow-x-auto p-2">
        <table className="table-cx min-w-[760px]">
          <thead><tr><th>{t("admin.date")}</th><th>{t("adminAudit.actor")}</th><th>{t("adminAudit.action")}</th><th>{t("adminAudit.entity")}</th><th>{t("adminAudit.data")}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{dateTime(r.created_at, locale)}</td>
                <td>{r.actor_name || t("adminAudit.system")}{r.ip && <span className="block text-xs text-subtle">{r.ip}</span>}</td>
                <td className="font-semibold">{r.action}</td>
                <td className="text-xs">{r.entity}<span className="block text-subtle">{r.entity_id}</span></td>
                <td><code className="block max-w-[360px] truncate text-xs" title={JSON.stringify(r.data)}>{JSON.stringify(r.data)}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex justify-between">
        {page > 1 ? <Link className="btn btn-outline btn-sm" href={`?page=${page - 1}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`}>{t("admin.previous")}</Link> : <span />}
        {rows.length === 100 && <Link className="btn btn-outline btn-sm" href={`?page=${page + 1}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`}>{t("admin.next")}</Link>}
      </div>
    </>
  );
}
