import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { listVehiclesAdmin } from "@/server/services/admin";
import { PageTitle } from "@/components/layout/DashboardNav";
import { PillTabs, SearchBar } from "@/components/admin/Tabs";
import { StatusChip } from "@/components/ui/StatusChip";
import { date } from "@/lib/format";

const STATUSES = ["pending_review", "published", "draft", "rejected", "suspended", "archived"];

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.vehicles"), robots: { index: false } };
}

export default async function AdminVehiclesPage({ searchParams }: { searchParams: Promise<{ q?: string; statut?: string }> }) {
  await requireAdminPage("vehicles");
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const sp = await searchParams;
  const status = STATUSES.includes(sp.statut || "") ? sp.statut : undefined;
  const rows = await listVehiclesAdmin({ status, q: sp.q?.trim() });
  return (
    <>
      <PageTitle title={t("admin.vehicles")} subtitle={t("adminVehicles.subtitle")} />
      <SearchBar q={sp.q} placeholder={t("adminVehicles.searchPh")} hidden={{ statut: status }} label={t("admin.search")} />
      <PillTabs items={[{ href: `?${sp.q ? `q=${encodeURIComponent(sp.q)}` : ""}`, label: t("admin.all"), active: !status },
        ...STATUSES.map((s) => ({ href: `?statut=${s}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`, label: t(`enums.vehicleStatus.${s}`), active: status === s }))]} />
      {rows.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p> : (
        <ul className="card divide-y divide-line">
          {rows.map((v) => (
            <li key={v.id}><Link href={`/admin/annonces/${v.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface/60">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{v.title}</p>
                <p className="truncate text-sm text-muted">{v.company_name || v.owner_name} · {v.city_name} · {t(`enums.categoryOne.${v.category}`)}</p>
                <p className="text-xs text-subtle">{date(v.updated_at, locale)} · {t("adminVehicles.photos", { n: v.photos })}</p>
              </div>
              <StatusChip status={v.status} label={t(`enums.vehicleStatus.${v.status}`)} />
            </Link></li>
          ))}
        </ul>
      )}
    </>
  );
}
