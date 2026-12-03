import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { listIncidents, listReports } from "@/server/services/admin";
import { db } from "@/server/db";
import { handleReportAction, updateIncidentAction } from "../actions";
import { PageTitle } from "@/components/layout/DashboardNav";
import { PillTabs } from "@/components/admin/Tabs";
import { ActButton, StatusForm } from "@/components/admin/Controls";
import { StatusChip } from "@/components/ui/StatusChip";
import { dateTime } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.disputes"), robots: { index: false } };
}

export default async function AdminDisputesPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  await requireAdminPage("disputes");
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const { onglet } = await searchParams;
  const tab = onglet === "reports" ? "reports" : "incidents";
  const incidents = tab === "incidents" ? await listIncidents() : [];
  const reports = tab === "reports" ? await listReports("open") : [];
  const photoCounts = incidents.length ? await db()`select id, cardinality(photo_paths) as n from cx.incidents where id = any(${incidents.map((i) => i.id)})` : [];
  return (
    <>
      <PageTitle title={t("admin.disputes")} subtitle={t("adminDisputes.subtitle")} />
      <PillTabs items={[{ href: "?onglet=incidents", label: t("adminDisputes.incidents"), active: tab === "incidents" }, { href: "?onglet=reports", label: t("adminDisputes.reports"), active: tab === "reports" }]} />
      {tab === "incidents" && (incidents.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p> : (
        <ul className="grid gap-4">
          {incidents.map((i) => {
            const n = Number(photoCounts.find((p) => p.id === i.id)?.n || 0);
            return (
              <li key={i.id} className="card grid min-w-0 gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="min-w-0 text-sm">
                  <div className="flex flex-wrap items-center gap-2"><p className="font-bold">{t(`enums.incidentType.${i.type}`)}</p><StatusChip status={i.status} label={t(`enums.incidentStatus.${i.status}`)} /></div>
                  <p className="mt-1 text-muted"><Link href={`/admin/reservations/${i.booking_id}`} className="font-semibold text-brand-700 hover:underline">{i.reference}</Link> · {t("adminDisputes.reporter", { name: i.reporter_name, role: t(`enums.role.${i.reporter_role}`) })}</p>
                  <p className="text-xs text-subtle">{dateTime(i.created_at, locale)}</p>
                  <p className="mt-2 whitespace-pre-line">{i.description}</p>
                  {n > 0 && <p className="mt-2 flex flex-wrap gap-2">{Array.from({ length: n }, (_, k) => <a key={k} href={`/api/v1/files/incident/${i.id}/${k}`} target="_blank" rel="noreferrer" className="chip bg-surface font-semibold text-brand-700">Photo {k + 1}</a>)}</p>}
                </div>
                <StatusForm action={updateIncidentAction.bind(null, i.id)} value={i.status} withNote noteLabel={t("adminDisputes.notes")} initialNote={i.admin_notes}
                  options={["open", "in_review", "resolved", "rejected"].map((s) => [s, t(`enums.incidentStatus.${s}`)])} buttonLabel={t("adminDisputes.setStatus")} />
              </li>
            );
          })}
        </ul>
      ))}
      {tab === "reports" && (reports.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p> : (
        <ul className="grid gap-4">
          {reports.map((r) => (
            <li key={r.id} className="card grid gap-3 p-5 text-sm">
              <div className="flex flex-wrap items-center gap-2"><p className="font-bold">{t(`enums.reportReason.${r.reason}`)}</p><span className="text-muted">· {r.reporter_name} · {dateTime(r.created_at, locale)}</span></div>
              <p>{r.target_type === "vehicle" ? <Link href={`/admin/annonces/${r.target_id}`} className="font-semibold text-brand-700 hover:underline">{t("adminDisputes.reportTarget", { type: t(`adminDisputes.targetType.${r.target_type}`), label: r.target_label || r.target_id })}</Link>
                : r.target_type === "user" ? <Link href={`/admin/utilisateurs/${r.target_id}`} className="font-semibold text-brand-700 hover:underline">{t("adminDisputes.reportTarget", { type: t(`adminDisputes.targetType.${r.target_type}`), label: r.target_label || r.target_id })}</Link>
                : t("adminDisputes.reportTarget", { type: t(`adminDisputes.targetType.${r.target_type}`), label: r.target_id })}</p>
              {r.details && <p className="whitespace-pre-line text-muted">{r.details}</p>}
              <div className="flex flex-wrap gap-2">
                <ActButton action={handleReportAction.bind(null, r.id, "actioned")} label={t("adminDisputes.actioned")} className="btn btn-dark btn-sm" />
                <ActButton action={handleReportAction.bind(null, r.id, "reviewed")} label={t("adminDisputes.reviewed")} />
                <ActButton action={handleReportAction.bind(null, r.id, "dismissed")} label={t("adminDisputes.dismissed")} className="btn btn-ghost btn-sm" />
              </div>
            </li>
          ))}
        </ul>
      ))}
    </>
  );
}
