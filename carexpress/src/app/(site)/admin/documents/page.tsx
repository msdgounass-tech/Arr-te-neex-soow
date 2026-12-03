import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { documentQueue } from "@/server/services/documents";
import { PageTitle } from "@/components/layout/DashboardNav";
import { PillTabs } from "@/components/admin/Tabs";
import { DocReview } from "@/components/admin/DocReview";
import { StatusChip } from "@/components/ui/StatusChip";
import { Icon } from "@/components/ui/Icon";
import { date } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.documents"), robots: { index: false } };
}

export default async function AdminDocumentsPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  await requireAdminPage("documents");
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const { onglet } = await searchParams;
  const tab = ["pending", "approved", "rejected"].includes(onglet || "") ? onglet! : "pending";
  const docs = await documentQueue(tab);
  return (
    <>
      <PageTitle title={t("admin.documents")} subtitle={t("adminDocs.subtitle")} />
      <PillTabs items={["pending", "approved", "rejected"].map((k) => ({ href: `?onglet=${k}`, label: t(`adminDocs.tabs.${k}`), active: tab === k }))} />
      {docs.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p> : (
        <ul className="grid gap-4">
          {docs.map((d) => (
            <li key={d.id} className="card grid min-w-0 gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><p className="font-bold">{t(`enums.docType.${d.type}`)}</p><StatusChip status={d.status} label={t(`enums.docStatus.${d.status}`)} /></div>
                <p className="mt-1 text-sm"><Link href={`/admin/utilisateurs/${d.user_id}`} className="font-semibold text-brand-700 hover:underline">{d.full_name}</Link>
                  <span className="text-muted"> · {d.phone}{d.is_owner ? ` · ${t(`enums.ownerType.${d.owner_type}`)}` : ""}</span></p>
                {d.vehicle_title && <p className="text-sm text-muted">{t("adminDocs.vehicle", { title: d.vehicle_title })}</p>}
                <p className="mt-1 text-xs text-subtle">{date(d.created_at, locale)}{d.expires_on ? ` · exp. ${date(d.expires_on, locale)}` : ""} · {d.mime_type}</p>
                <a href={`/api/v1/files/document/${d.id}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm mt-3"><Icon name="file" size={16} /> {t("adminDocs.openFile")}</a>
              </div>
              {tab === "pending" && <DocReview id={d.id} expiresOn={d.expires_on ? new Date(d.expires_on).toISOString().slice(0, 10) : ""} />}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
