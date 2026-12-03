import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireOwnerPage } from "@/server/session";
import { tr } from "@/i18n";
import { ownerVehicles } from "@/server/services/vehicles";
import { PageTitle } from "@/components/layout/DashboardNav";
import { StatusChip } from "@/components/ui/StatusChip";
import { EmptyState } from "@/components/ui/Section";
import { Icon } from "@/components/ui/Icon";
import { date, money, photoUrl } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "vehiclesPage.title"), robots: { index: false } };
}

export default async function OwnerVehiclesPage({ searchParams }: { searchParams: Promise<{ archive?: string; supprime?: string }> }) {
  const user = await requireOwnerPage();
  const locale = await currentLocale();
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, k, v);
  const sp = await searchParams;
  const list = await ownerVehicles(user.id);
  return (
    <>
      <PageTitle title={t("vehiclesPage.title")} subtitle={t("vehiclesPage.subtitle")}
        actions={<Link href="/proprietaire/vehicules/nouveau" className="btn btn-primary"><Icon name="plus" size={17} /> {t("vehiclesPage.add")}</Link>} />
      {(sp.archive || sp.supprime) && <p role="status" className="mb-4 rounded-xl bg-success-50 px-4 py-3 text-sm font-semibold text-success">{t(sp.archive ? "vehiclesPage.archived" : "vehiclesPage.deleted")}</p>}
      {list.length === 0 ? (
        <EmptyState icon="car" title={t("vehiclesPage.empty")} action={<Link href="/proprietaire/vehicules/nouveau" className="btn btn-primary">{t("vehiclesPage.add")}</Link>} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {list.map((v) => {
            const featured = v.featured_until && new Date(v.featured_until) > new Date();
            return (
              <li key={v.id} className="card flex min-w-0 flex-col overflow-hidden">
                <div className="relative aspect-[16/9] bg-surface">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {v.photo_id ? <img src={photoUrl(v.photo_id)!} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-subtle"><Icon name="image" size={34} /></div>}
                  <span className="absolute left-3 top-3"><StatusChip status={v.status} label={t(`enums.vehicleStatus.${v.status}`)} /></span>
                  {featured && <span className="chip chip-brand absolute right-3 top-3"><Icon name="sparkle" size={13} /> {date(v.featured_until, locale)}</span>}
                </div>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <h2 className="truncate text-base font-bold">{v.title}</h2>
                  <p className="text-sm text-muted">{t(`enums.categoryOne.${v.category}`)} · {v.city_name} · {v.year}</p>
                  <p className="text-sm">
                    {v.price_self_drive && <span className="mr-3"><strong>{money(v.price_self_drive, locale)}</strong> <span className="text-muted">{t("vehiclesPage.perDay")} · {t("vehicleForm.selfDrive")}</span></span>}
                    {v.price_with_driver && <span><strong>{money(v.price_with_driver, locale)}</strong> <span className="text-muted">{t("vehiclesPage.perDay")} · {t("vehicleForm.withDriver")}</span></span>}
                  </p>
                  {v.status === "rejected" && v.rejection_reason && <p className="text-sm font-semibold text-danger">{t("vehiclesPage.rejected", { reason: v.rejection_reason })}</p>}
                  <p className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs font-semibold text-subtle">
                    <span>{t("vehiclesPage.activeBookings", { n: v.active_bookings })}</span>
                    <span>{t("vehiclesPage.completed", { n: v.completed_bookings })}</span>
                    <span>{t("vehiclesPage.views", { n: v.views ?? 0 })}</span>
                    {v.rating_count > 0 && <span className="inline-flex items-center gap-1"><Icon name="star" size={12} className="text-brand" /> {Number(v.rating_avg).toFixed(1)} ({v.rating_count})</span>}
                  </p>
                  <Link href={`/proprietaire/vehicules/${v.id}`} className="btn btn-outline btn-sm mt-2" aria-label={`${t("vehiclesPage.edit")} ${v.title}`}>{t("vehiclesPage.edit")}</Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
