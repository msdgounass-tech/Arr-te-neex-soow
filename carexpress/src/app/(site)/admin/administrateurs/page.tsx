import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { listAdmins } from "@/server/services/admin";
import { PageTitle } from "@/components/layout/DashboardNav";
import { StatusChip } from "@/components/ui/StatusChip";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.admins"), robots: { index: false } };
}

export default async function AdminAdminsPage() {
  await requireAdminPage("admins");
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  const rows = await listAdmins();
  return (
    <>
      <PageTitle title={t("admin.admins")} subtitle={t("adminAdmins.subtitle")} />
      <p className="mb-4 text-sm text-muted">{t("adminAdmins.add")} <Link href="/admin/utilisateurs" className="font-semibold text-brand-700 underline">{t("admin.users")}</Link></p>
      <ul className="card divide-y divide-line">
        {rows.map((a) => (
          <li key={a.user_id}><Link href={`/admin/utilisateurs/${a.user_id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-surface/60">
            <span className="min-w-0 flex-1"><span className="block font-semibold">{a.full_name}</span><span className="block truncate text-sm text-muted">{a.email}</span>
              <span className="block text-xs text-subtle">{a.is_super ? t("adminUsers.superAdmin") : (a.permissions as string[]).map((p) => t(`adminUsers.perm.${p}`)).join(", ")}</span></span>
            <StatusChip status={a.status} label={t(`adminUsers.status.${a.status}`)} />
          </Link></li>
        ))}
      </ul>
    </>
  );
}
