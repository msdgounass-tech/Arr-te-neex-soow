import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { clsx } from "clsx";
import { currentLocale, requireOwnerPage } from "@/server/session";
import { tr } from "@/i18n";
import { calendar, listCities, MAX_PHOTOS, ownerVehicle, publicationChecklist, toVehicleInput } from "@/server/services/vehicles";
import { activePartners, activePolicies, featuredRequests } from "@/server/services/owner";
import { VehicleForm } from "@/components/owner/VehicleForm";
import { PhotoManager } from "@/components/owner/PhotoManager";
import { VehicleDocUpload } from "@/components/owner/VehicleDocUpload";
import { CalendarBlocks } from "@/components/owner/CalendarBlocks";
import { PublicationPanel } from "@/components/owner/PublicationPanel";
import { StatusChip } from "@/components/ui/StatusChip";
import { Icon } from "@/components/ui/Icon";
import { date } from "@/lib/format";

const TABS = ["details", "photos", "documents", "calendar", "publication"] as const;
type Tab = (typeof TABS)[number];

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "owner.vehicles"), robots: { index: false } };
}

export default async function OwnerVehiclePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string; cree?: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await requireOwnerPage();
  const data = await ownerVehicle(user.id, id);
  if (!data || data.v.status === "archived") notFound();
  const { v, photos, docs } = data;
  const locale = await currentLocale();
  const t = (k: string, vars?: Record<string, string | number>) => tr(locale, k, vars);
  const sp = await searchParams;
  const tab: Tab = (TABS as readonly string[]).includes(sp.onglet || "") ? (sp.onglet as Tab) : sp.cree ? "photos" : "details";

  return (
    <>
      <Link href="/proprietaire/vehicules" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("vehicleEdit.back")}</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.5rem] font-extrabold leading-tight sm:text-[1.9rem]">{v.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusChip status={v.status} label={t(`enums.vehicleStatus.${v.status}`)} />
            <span className="text-sm text-muted">{v.plate_number}</span>
          </div>
        </div>
        {v.status === "published" && <Link href={`/voitures/${v.id}`} target="_blank" className="btn btn-outline btn-sm"><Icon name="eye" size={16} /> {t("vehicleEdit.viewPublic")}</Link>}
      </div>
      {sp.cree && <p role="status" className="mb-4 rounded-xl bg-success-50 px-4 py-3 text-sm font-semibold text-success">{t("vehicleForm.saved")} {t("vehicleEdit.photosHint")}</p>}

      <nav className="-mx-1 mb-6 flex gap-1 overflow-x-auto border-b border-line px-1" aria-label={t("owner.vehicles")}>
        {TABS.map((k) => (
          <Link key={k} href={`/proprietaire/vehicules/${v.id}?onglet=${k}`} aria-current={tab === k ? "page" : undefined}
            className={clsx("shrink-0 border-b-2 px-3 py-2.5 text-sm font-bold", tab === k ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink")}>
            {t(`vehicleEdit.tabs.${k}`)}{k === "photos" && <span className="ml-1 text-xs text-subtle">{photos.length}</span>}
          </Link>
        ))}
      </nav>

      {tab === "details" && (async () => {
        const [cities, partners, policies] = await Promise.all([listCities(), activePartners(), activePolicies()]);
        return <VehicleForm vehicleId={v.id} initial={toVehicleInput(v) as Record<string, unknown>} cities={cities} partners={partners as never} policies={policies as never} />;
      })()}

      {tab === "photos" && <PhotoManager key={photos.map((p) => p.id).join()} vehicleId={v.id} photos={photos.map((p) => p.id as string)} max={MAX_PHOTOS} />}

      {tab === "documents" && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section className="min-w-0">
            <p className="mb-3 text-sm text-muted">{t("vehicleEdit.documentsHint")}</p>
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
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-sm text-muted">{t("vehicleEdit.personalDocs")} <Link href="/compte/documents" className="font-semibold text-brand-700 underline">{t("vehicleEdit.personalDocsLink")}</Link>.</p>
          </section>
          <VehicleDocUpload vehicleId={v.id} types={["vehicle_registration", "technical_inspection", ...(v.insurance_type === "owner" ? ["vehicle_insurance"] : [])]} />
        </div>
      )}

      {tab === "calendar" && (async () => {
        const now = new Date();
        const entries = await calendar(v.id, now, new Date(now.getTime() + 365 * 86400_000), true);
        return <CalendarBlocks vehicleId={v.id} entries={entries} />;
      })()}

      {tab === "publication" && (async () => {
        const [missingSubmit, missingStrict, requests] = await Promise.all([publicationChecklist(v.id, false), publicationChecklist(v.id, true), featuredRequests(user.id, v.id)]);
        return (
          <PublicationPanel vehicleId={v.id} status={v.status} rejectionReason={v.rejection_reason}
            missing={missingSubmit} pendingValidation={missingStrict.filter((m) => !missingSubmit.includes(m))}
            featuredUntil={v.featured_until ? new Date(v.featured_until).toISOString() : null}
            requests={requests.map((r) => ({ id: r.id, days: r.days, status: r.status, created_at: new Date(r.created_at).toISOString() }))} />
        );
      })()}
    </>
  );
}
