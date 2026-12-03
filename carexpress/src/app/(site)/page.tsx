import Link from "next/link";
import { currentLocale, currentUser } from "@/server/session";
import { tr, type Vars } from "@/i18n";
import { db } from "@/server/db";
import { categoryCounts, cityCounts, featuredVehicles, popularVehicles, CATEGORIES } from "@/server/services/vehicles";
import { favoriteIds } from "@/server/services/social";
import { getSettings } from "@/server/services/admin";
import { Hero } from "@/components/home/Hero";
import { SectionHeading, EmptyState } from "@/components/ui/Section";
import { VehicleGrid } from "@/components/vehicles/VehicleGrid";
import { CategoryGlyph } from "@/components/vehicles/CategoryGlyph";
import { Icon } from "@/components/ui/Icon";
import { money } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const locale = await currentLocale();
  const t = (k: string, v?: Vars) => tr(locale, k, v);
  const user = await currentUser();
  const [settings, cities, cats, popular, featured, favs, reviews] = await Promise.all([
    getSettings(),
    cityCounts(),
    categoryCounts(),
    popularVehicles(6),
    featuredVehicles(6),
    user ? favoriteIds(user.id) : Promise.resolve([] as string[]),
    db()`select r.rating, r.comment, r.created_at, split_part(u.full_name, ' ', 1) as author, c.name as city, v.make, v.model
      from cx.reviews r join cx.users u on u.id = r.client_id join cx.vehicles v on v.id = r.vehicle_id join cx.cities c on c.id = v.city_id
      where r.status = 'published' and r.rating >= 4 and length(r.comment) >= 20 order by r.created_at desc limit 3`,
  ]);
  const rate = Math.round(Number(settings.commission?.rate ?? 0.1) * 100);
  const heroImage = (settings.home?.hero_image as string | null) || null;
  const popularCities = cities.filter((c) => c.is_popular).slice(0, 7);
  const total = Object.values(cats).reduce((a, b) => a + b, 0);

  return (
    <>
      <Hero t={t} cities={cities.map((c) => ({ slug: c.slug, name: c.name, region: c.region }))} heroImage={heroImage ? `/api/v1/files/site/${heroImage}` : null} />

      {/* Catégories */}
      <section className="container-cx mt-12 md:mt-16">
        <SectionHeading title={t("home.categoriesTitle")} subtitle={t("home.categoriesSubtitle")} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
          {CATEGORIES.map((c) => (
            <Link key={c} href={`/voitures?category=${c}`} className="group flex flex-col rounded-[20px] border border-line bg-white p-4 transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-card">
              <CategoryGlyph category={c} className="h-11 w-auto self-start text-ink transition group-hover:text-brand" />
              <span className="mt-4 font-display text-[0.95rem] font-bold leading-tight text-ink">{t(`enums.category.${c}`)}</span>
              <span className="mt-1 text-xs leading-snug text-muted">{t(`enums.categoryText.${c}`)}</span>
              <span className="mt-3 text-xs font-bold text-brand-600">{t("home.vehiclesCount", { n: cats[c] || 0 })}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Voitures populaires */}
      <section className="container-cx mt-20">
        <SectionHeading title={t("home.popularTitle")} subtitle={t("home.popularSubtitle")} href="/voitures" linkLabel={t("common.seeAll")} />
        {popular.length ? (
          <VehicleGrid items={popular} favorites={favs} loggedIn={!!user} />
        ) : (
          <EmptyState icon="car" title={t("search.empty")} text={t("home.emptyCatalog")} action={<Link href="/devenir-partenaire" className="btn btn-primary">{t("home.ownerCta")}</Link>} />
        )}
      </section>

      {/* Sélection mise en avant */}
      {featured.length > 0 && (
        <section className="mt-20 bg-surface/70 py-16">
          <div className="container-cx">
            <SectionHeading eyebrow="CarExpress" title={t("home.featuredTitle")} subtitle={t("home.featuredSubtitle")} />
            <VehicleGrid items={featured} favorites={favs} loggedIn={!!user} />
          </div>
        </section>
      )}

      {/* Villes populaires */}
      <section className="container-cx mt-20">
        <SectionHeading title={t("home.citiesTitle")} subtitle={t("home.citiesSubtitle")} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {popularCities.map((c, i) => (
            <Link key={c.slug} href={`/voitures?city=${c.slug}`}
              className={`group relative flex min-h-[140px] flex-col justify-end overflow-hidden rounded-[22px] p-5 transition hover:-translate-y-0.5 ${i === 0 ? "bg-ink text-white md:row-span-2 md:min-h-[296px]" : "border border-line bg-white"}`}>
              <span className={`absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full transition group-hover:bg-cx-gradient group-hover:text-white ${i === 0 ? "bg-white/10" : "bg-surface"}`}>
                <Icon name="arrowRight" size={16} />
              </span>
              {i === 0 && <div className="bg-cx-gradient absolute inset-0 opacity-80" />}
              {i === 0 && <div className="absolute inset-0 opacity-50 [background-image:repeating-linear-gradient(-14deg,transparent_0_26px,rgb(255_90_31/0.18)_26px_28px)]" />}
              <span className={`relative font-display text-xl font-bold ${i === 0 ? "text-white md:text-3xl" : "text-ink"}`}>{c.name}</span>
              <span className={`relative mt-1 text-sm font-semibold ${i === 0 ? "text-white/85" : "text-muted"}`}>{c.region} · {t("home.vehiclesCount", { n: c.vehicles })}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Pourquoi CarExpress */}
      <section className="container-cx mt-24">
        <SectionHeading eyebrow="CarExpress" title={t("home.whyTitle")} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[["shield", 1], ["receipt", 2], ["wallet", 3], ["lock", 4]].map(([icon, n]) => (
            <div key={n} className="rounded-[22px] border border-line bg-white p-6">
              <span className="bg-cx-gradient grid h-12 w-12 place-items-center rounded-2xl text-white shadow-brand"><Icon name={String(icon)} size={24} /></span>
              <h3 className="mt-5 text-lg font-bold">{t(`home.why${n}Title`)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{t(`home.why${n}Text`)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Comment ça marche */}
      <section id="comment-ca-marche" className="relative mt-24 scroll-mt-24 overflow-hidden bg-ink py-20 text-white">
        <div className="bg-cx-gradient pointer-events-none absolute -right-40 -top-40 h-[460px] w-[460px] rounded-full opacity-30 blur-3xl" aria-hidden="true" />
        <div className="container-cx relative">
          <p className="eyebrow !text-brand">CarExpress</p>
          <h2 className="mt-3 text-[1.9rem] font-bold !text-white sm:text-[2.3rem]">{t("home.howTitle")}</h2>
          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[["search", 1], ["calendar", 2], ["card", 3], ["route", 4]].map(([icon, n]) => (
              <li key={n} className="relative rounded-[22px] border border-white/10 bg-white/[0.04] p-6">
                <span className="text-cx-gradient font-display text-5xl font-extrabold">0{n}</span>
                <Icon name={String(icon)} size={22} className="absolute right-6 top-7 text-white/50" />
                <h3 className="mt-4 text-lg font-bold !text-white">{t(`home.how${n}Title`)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/65">{t(`home.how${n}Text`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Avis clients (uniquement des avis réels) */}
      <section className="container-cx mt-24">
        <SectionHeading title={t("home.reviewsTitle")} />
        {reviews.length ? (
          <div className="grid gap-4 md:grid-cols-3">
            {reviews.map((r, i) => (
              <figure key={i} className="flex flex-col rounded-[22px] border border-line bg-white p-6">
                <div className="flex gap-0.5 text-brand">{Array.from({ length: 5 }, (_, k) => <Icon key={k} name="star" size={17} className={k < r.rating ? "fill-brand" : "opacity-25"} />)}</div>
                <blockquote className="mt-4 flex-1 text-[0.98rem] leading-relaxed text-ink-2">« {r.comment} »</blockquote>
                <figcaption className="mt-5 text-sm"><span className="font-bold text-ink">{r.author}</span> <span className="text-muted">· {r.make} {r.model}, {r.city}</span></figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <EmptyState icon="star" title={t("home.reviewsTitle")} text={t("home.reviewsEmpty")} />
        )}
      </section>

      {/* Devenir propriétaire partenaire */}
      <section className="container-cx mt-24">
        <div className="bg-cx-gradient relative overflow-hidden rounded-[32px] px-6 py-12 text-white md:px-14 md:py-16">
          <div className="absolute inset-0 opacity-30 [background-image:repeating-linear-gradient(-14deg,transparent_0_30px,rgb(255_255_255/0.18)_30px_32px)]" />
          <div className="relative grid items-center gap-10 lg:grid-cols-[1.3fr_1fr]">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-white/85">{t("home.ownerEyebrow")}</p>
              <h2 className="mt-3 text-[1.9rem] font-extrabold leading-tight !text-white sm:text-[2.5rem]">{t("home.ownerTitle")}</h2>
              <p className="mt-4 max-w-xl text-white/90">{t("home.ownerText", { rate })}</p>
              <ul className="mt-6 grid gap-2.5 text-sm font-bold">
                {[1, 2, 3].map((n) => (
                  <li key={n} className="flex items-center gap-2"><Icon name="checkCircle" size={18} /> {t(`home.ownerPoint${n}`)}</li>
                ))}
              </ul>
              <Link href="/devenir-partenaire" className="btn btn-dark btn-lg mt-8">{t("home.ownerCta")} <Icon name="arrowRight" size={18} /></Link>
            </div>
            <div className="rounded-[24px] bg-white p-6 text-ink shadow-lift">
              <p className="text-sm font-bold text-muted">{t("home.ownerExample")}</p>
              <p className="mt-2 font-display text-3xl font-extrabold">{money(50000, locale)}</p>
              <div className="mt-5 space-y-3 text-sm">
                <div className="flex justify-between"><span className="text-muted">{t("home.ownerExampleCommission")} ({rate} %)</span><span className="font-bold">− {money(50000 * rate / 100, locale)}</span></div>
                <div className="h-px bg-line" />
                <div className="flex justify-between text-base"><span className="font-bold">{t("home.ownerExampleShare")}</span><span className="font-display font-extrabold text-brand-600">{money(50000 - 50000 * rate / 100, locale)}</span></div>
              </div>
            </div>
          </div>
        </div>
      </section>
      {total === 0 && <span className="sr-only">{t("home.emptyCatalog")}</span>}
    </>
  );
}
