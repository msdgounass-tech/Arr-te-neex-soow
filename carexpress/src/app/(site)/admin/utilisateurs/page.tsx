import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { listUsers } from "@/server/services/admin";
import { PageTitle } from "@/components/layout/DashboardNav";
import { PillTabs, SearchBar } from "@/components/admin/Tabs";
import { StatusChip } from "@/components/ui/StatusChip";
import { Icon } from "@/components/ui/Icon";
import { date } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.users"), robots: { index: false } };
}

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string; statut?: string; page?: string }> }) {
  await requireAdminPage("users");
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const sp = await searchParams;
  const role = ["client", "owner", "admin"].includes(sp.role || "") ? (sp.role as "client" | "owner" | "admin") : undefined;
  const status = ["active", "suspended"].includes(sp.statut || "") ? sp.statut : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, total } = await listUsers({ q: sp.q, role, status, page });
  const qs = (o: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ q: sp.q, role, statut: status, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <>
      <PageTitle title={t("admin.users")} subtitle={t("adminUsers.subtitle")} />
      <SearchBar q={sp.q} placeholder={t("adminUsers.searchPh")} hidden={{ role, statut: status }} label={t("admin.search")} />
      <PillTabs items={[
        { href: qs({ role: undefined, page: undefined }), label: t("admin.all"), active: !role },
        ...(["client", "owner", "admin"] as const).map((r) => ({ href: qs({ role: r, page: undefined }), label: t(`adminUsers.roles.${r}`), active: role === r })),
        ...(["active", "suspended"] as const).map((s) => ({ href: qs({ statut: status === s ? undefined : s, page: undefined }), label: t(`adminUsers.statuses.${s}`), active: status === s })),
      ]} />
      <p className="mb-3 text-sm text-muted">{t("admin.results", { n: total })}</p>
      {rows.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p> : (
        <ul className="card divide-y divide-line">
          {rows.map((u) => (
            <li key={u.id}>
              <Link href={`/admin/utilisateurs/${u.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface/60">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{u.full_name}{u.company_name && <span className="text-muted"> · {u.company_name}</span>}</p>
                  <p className="truncate text-sm text-muted">{u.email} · {u.phone}</p>
                  <p className="text-xs text-subtle">{t("adminUsers.since", { date: date(u.created_at, locale) })} · {t("adminUsers.bookings", { n: u.bookings })}{u.is_owner && ` · ${t("adminUsers.vehicles", { n: u.vehicles })}`}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {u.is_owner && <span className="chip bg-surface text-ink">{t(`enums.ownerType.${u.owner_type}`)}</span>}
                  {u.permissions && <span className="chip chip-brand"><Icon name="shield" size={12} /> {u.is_super ? "Super" : "Admin"}</span>}
                  {!(u.email_verified_at && u.phone_verified_at) && <span className="chip bg-surface text-muted">{t("adminUsers.notVerified")}</span>}
                  <StatusChip status={u.status} label={t(`adminUsers.status.${u.status}`)} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {total > 30 && (
        <div className="mt-4 flex justify-between">
          {page > 1 ? <Link className="btn btn-outline btn-sm" href={qs({ page: String(page - 1) })}>{t("admin.previous")}</Link> : <span />}
          {page * 30 < total && <Link className="btn btn-outline btn-sm" href={qs({ page: String(page + 1) })}>{t("admin.next")}</Link>}
        </div>
      )}
    </>
  );
}
