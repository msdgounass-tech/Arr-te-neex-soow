import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { currentLocale, currentUser } from "@/server/session";
import { tr, type Vars } from "@/i18n";
import { listCities, searchSchema, searchVehicles } from "@/server/services/vehicles";
import { favoriteIds } from "@/server/services/social";
import { Filters, SortSelect } from "@/components/search/Filters";
import { VehicleGrid } from "@/components/vehicles/VehicleGrid";
import { EmptyState } from "@/components/ui/Section";
import { Icon } from "@/components/ui/Icon";
import { shortDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "search.title") };
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const flat = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]).filter(([, v]) => v !== "" && v != null));
  const parsed = searchSchema.safeParse(flat);
  const f = parsed.success ? parsed.data : searchSchema.parse({});
  const locale = await currentLocale();
  const t = (k: string, v?: Vars) => tr(locale, k, v);
  const user = await currentUser();
  const [res, cities, favs] = await Promise.all([searchVehicles(f), listCities(), user ? favoriteIds(user.id) : Promise.resolve([] as string[])]);
  const city = cities.find((c) => c.slug === f.city);
  // Transmet les dates et la formule à la fiche véhicule pour pré-remplir la réservation
  const carry = new URLSearchParams();
  if (f.start) carry.set("start", f.start);
  if (f.end) carry.set("end", f.end);
  if (f.mode !== "any") carry.set("mode", f.mode);
  const pageLink = (p: number) => { const q = new URLSearchParams(flat as Record<string, string>); q.set("page", String(p)); return `/voitures?${q}`; };
  const title = f.lat ? t("search.resultsNear", { n: res.total, radius: f.radius }) : city ? t("search.resultsIn", { n: res.total, city: city.name }) : t("search.results", { n: res.total });

  return (
    <div className="container-cx py-8 md:py-10">
      <div className="mb-6 flex flex-col gap-2">
        <h1 className="text-[1.75rem] font-bold sm:text-[2.1rem]">{t("search.title")}</h1>
        {f.start && f.end && (
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-muted">
            <Icon name="calendar" size={16} /> {shortDateTime(f.start, locale)} <Icon name="arrowRight" size={14} /> {shortDateTime(f.end, locale)}
          </p>
        )}
      </div>
      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <Suspense><Filters cities={cities.map((c) => ({ slug: c.slug, name: c.name, zones: c.zones }))} /></Suspense>
        <div>
          <div className="mb-5 flex items-center justify-between gap-3">
            <p className="font-display text-lg font-bold text-ink">{title}</p>
            <Suspense><SortSelect value={f.sort} /></Suspense>
          </div>
          {res.items.length ? (
            <>
              <VehicleGrid items={res.items} favorites={favs} loggedIn={!!user} query={carry.toString()} comparable />
              {res.pages > 1 && (
                <nav className="mt-10 flex items-center justify-center gap-2" aria-label="Pagination">
                  {res.page > 1 && <Link className="btn btn-outline btn-sm" href={pageLink(res.page - 1)}><Icon name="chevronLeft" size={16} /> {t("common.previous")}</Link>}
                  <span className="px-3 text-sm font-semibold text-muted">{t("common.page", { page: res.page, pages: res.pages })}</span>
                  {res.page < res.pages && <Link className="btn btn-outline btn-sm" href={pageLink(res.page + 1)}>{t("common.next")} <Icon name="chevronRight" size={16} /></Link>}
                </nav>
              )}
            </>
          ) : (
            <EmptyState icon="search" title={t("search.empty")} text={t("search.emptyHint")} action={<Link href="/voitures" className="btn btn-outline">{t("common.reset")}</Link>} />
          )}
        </div>
      </div>
    </div>
  );
}
