import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { userDocuments } from "@/server/services/documents";
import { PageTitle } from "@/components/layout/DashboardNav";
import { StatusChip } from "@/components/ui/StatusChip";
import { DocumentUpload, DeleteDocument } from "@/components/account/DocumentUpload";
import { Icon } from "@/components/ui/Icon";
import { date } from "@/lib/format";
import { safeNext } from "@/lib/safe-next";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "documentsPage.title") };
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  const user = await requireUserPage();
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string>) => tr(locale, k, v);
  const { suite } = await searchParams;
  const docs = (await userDocuments(user.id)).filter((d) => !d.vehicle_id);
  const types = ["id_card", "passport", "driver_license", ...(user.isOwner && user.ownerType !== "individual" ? ["business_registration"] : []), "proof_of_address"];
  return (
    <>
      <PageTitle title={t("documentsPage.title")} subtitle={t("documentsPage.subtitle")} />
      {suite && <Link href={safeNext(suite)} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><Icon name="chevronLeft" size={16} /> {t("documentsPage.backToBooking")}</Link>}
      <div className="mb-6 grid gap-2 text-sm text-muted">
        <p className="flex items-start gap-2"><Icon name="key" size={17} className="mt-0.5 text-brand" /> {t("documentsPage.needForSelfDrive")}</p>
        {user.isOwner && <p className="flex items-start gap-2"><Icon name="car" size={17} className="mt-0.5 text-brand" /> {t("documentsPage.needForOwner")}</p>}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section>
          {docs.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("documentsPage.empty")}</p> : (
            <ul className="card divide-y divide-line">
              {docs.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                  <Icon name="file" size={20} className="text-muted" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{t(`enums.docType.${d.type}`)}</p>
                    <p className="text-xs text-subtle">{date(d.created_at, locale)}{d.expires_on ? ` · exp. ${date(d.expires_on, locale)}` : ""}</p>
                    {d.status === "rejected" && d.rejection_reason && <p className="mt-1 text-sm text-danger">{t("documentsPage.rejected", { reason: d.rejection_reason })}</p>}
                  </div>
                  <StatusChip status={d.status} label={t(`enums.docStatus.${d.status}`)} />
                  <a href={`/api/v1/files/document/${d.id}`} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-700 hover:underline">{t("documentsPage.view")}</a>
                  {["pending", "rejected"].includes(d.status) && <DeleteDocument id={d.id} />}
                </li>
              ))}
            </ul>
          )}
        </section>
        <DocumentUpload types={types} />
      </div>
    </>
  );
}
