import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { featuredNow, listFeaturedRequests } from "@/server/services/admin";
import { decideFeaturedAction, setFeaturedAction } from "../actions";
import { PageTitle } from "@/components/layout/DashboardNav";
import { ActButton } from "@/components/admin/Controls";
import { date } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.featured"), robots: { index: false } };
}

export default async function AdminFeaturedPage() {
  await requireAdminPage("featured");
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const [requests, current] = await Promise.all([listFeaturedRequests("pending"), featuredNow()]);
  return (
    <>
      <PageTitle title={t("admin.featured")} subtitle={t("adminFeatured.subtitle")} />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="min-w-0">
          <h2 className="mb-3 text-lg font-bold">{t("adminFeatured.requests")}</h2>
          {requests.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("admin.none")}</p> : (
            <ul className="grid gap-3">
              {requests.map((r) => (
                <li key={r.id} className="card grid gap-2 p-4 text-sm">
                  <p><Link href={`/admin/annonces/${r.vehicle_id}`} className="font-bold text-brand-700 hover:underline">{r.vehicle_title}</Link> · {r.owner_name}</p>
                  <p className="text-muted">{t("adminFeatured.days", { n: r.days })} · {date(r.created_at, locale)}</p>
                  {r.message && <p className="rounded-xl bg-surface p-2.5">{r.message}</p>}
                  {r.vehicle_status !== "published" && <p className="font-semibold text-danger">{t("adminFeatured.notPublished")}</p>}
                  <div className="flex gap-2">
                    <ActButton action={decideFeaturedAction.bind(null, r.id, true)} label={t("adminFeatured.approve")} className="btn btn-primary btn-sm" />
                    <ActButton action={decideFeaturedAction.bind(null, r.id, false)} label={t("adminFeatured.reject")} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="min-w-0">
          <h2 className="mb-3 text-lg font-bold">{t("adminFeatured.current")}</h2>
          {current.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("adminFeatured.noCurrent")}</p> : (
            <ul className="card divide-y divide-line text-sm">
              {current.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1"><Link href={`/admin/annonces/${v.id}`} className="font-semibold hover:underline">{v.title}</Link><span className="block text-xs text-subtle">{v.owner_name} · {t("adminFeatured.until", { date: date(v.featured_until, locale) })}</span></span>
                  <ActButton action={setFeaturedAction.bind(null, v.id, null)} label={t("adminVehicles.featuredClear")} className="btn btn-ghost btn-sm" />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
