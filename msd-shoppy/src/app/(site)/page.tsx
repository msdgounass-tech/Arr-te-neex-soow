import Link from "next/link";
import { ProductGrid, ProductRail } from "@/components/product/ProductCard";
import { SearchLauncher } from "@/components/search/SearchLauncher";
import { AnnouncementCarousel, type Announcement } from "@/components/home/AnnouncementCarousel";
import { ClassifiedCard } from "@/components/classifieds/ClassifiedCard";
import type { Classified } from "@/lib/classifieds";
import { CartReminder } from "@/components/cart/CartReminder";
import { Icon } from "@/components/ui/Icon";
import { getCategories, getDomains, getTrustMap, searchProducts } from "@/lib/queries";
import { supabasePublic } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/env";
import { NICHES, nicheHref } from "@/lib/niches";
import type { Trust } from "@/lib/types";
import { cookies } from "next/headers";
import { readLang, t } from "@/lib/i18n";

export const revalidate = 60;


function Section({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  return (
    <section className="container-page mt-8">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 className="section-title text-lg md:text-xl">{title}</h2>
        {href && <Link href={href} className="link inline-flex min-h-10 shrink-0 items-center gap-0.5 text-sm">Tout voir <Icon name="chevron-right" size={16} /></Link>}
      </div>
      {children}
    </section>
  );
}

export default async function HomePage() {
  const lang = readLang((await cookies()).get("lang")?.value);
  const [domains, categories, trending, newest, { data: ads }, { data: activity }] = await Promise.all([
    getDomains(), getCategories(),
    searchProducts({ sort: "popular", perPage: 10, available: true }),
    searchProducts({ sort: "newest", perPage: 12 }),
    isSupabaseConfigured ? supabasePublic().from("home_announcements").select("id, title, subtitle, href, emoji").eq("active", true).order("position").limit(6)
      : Promise.resolve({ data: [] }),
    isSupabaseConfigured ? supabasePublic().rpc("niche_activity") : Promise.resolve({ data: [] }),
  ]);
  const { data: cls } = isSupabaseConfigured ? await supabasePublic().rpc("search_classifieds", { p_limit: 4 }) : { data: [] };
  const classifieds = (cls ?? []) as Classified[];
  const trust: Record<string, Trust> = await getTrustMap([...trending.items, ...newest.items].map((p) => p.shop.id));
  // Tri par ce qui marche le plus (consultations, paniers, commandes sur 30 jours) ; « Tendance » reste en tête.
  const score = new Map(((activity ?? []) as { kind: string; slug: string; score: number }[]).map((a) => [`${a.kind}:${a.slug}`, Number(a.score)]));
  const scoreOf = (n: (typeof NICHES)[number]) => n.trending ? Infinity : score.get(n.domain ? `domain:${n.domain}` : `category:${n.category}`) ?? 0;
  const niches = NICHES.map((n, i) => ({ ...n, i, href: nicheHref(n, domains, categories) })).filter((n) => n.href)
    .sort((a, b) => scoreOf(b) - scoreOf(a) || a.i - b.i);
  const announcements = (ads ?? []) as Announcement[];

  return (
    <>
      {/* Haut de page : l'orange descend du haut et se fond dans le blanc, en arrondi. */}
      <section className="bg-[radial-gradient(130%_100%_at_50%_0%,#f26b1d_0%,#f58a45_38%,#fcd3b6_62%,#ffffff_80%)] pb-2 pt-5 md:pt-8">
        <div className="container-page">
          <h1 className="sr-only">Shoppy by MSD — acheter auprès des boutiques du Sénégal</h1>
          <div className="mx-auto max-w-2xl"><SearchLauncher placeholder={t(lang, "search_hint")} /></div>
          {announcements.length > 0 && <AnnouncementCarousel items={announcements} />}
        </div>
      </section>

      <CartReminder />

      <section aria-label="Catégories" className="container-page mt-5">
        <ul className="grid grid-cols-4 gap-x-2 gap-y-4 sm:grid-cols-6 lg:grid-cols-10">
          {niches.map((n) => (
            <li key={n.label}>
              <Link href={n.href!} className="press group flex flex-col items-center gap-1.5 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={n.image} alt="" width={120} height={120} loading="lazy" decoding="async"
                  className="aspect-square w-full max-w-[4.5rem] rounded-2xl bg-[#f4f6f8] object-cover transition-opacity group-hover:opacity-90" />
                <span className="line-clamp-2 text-[11.5px] font-medium leading-tight text-ink">{n.label}</span>
              </Link>
            </li>))}
        </ul>
      </section>

      {/* Petites annonces : demandes et offres de services entre particuliers. */}
      <section aria-labelledby="pa-title" className="container-page mt-8">
        <div className="rounded-3xl bg-ink p-5 text-white md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 id="pa-title" className="text-lg font-bold">Petites annonces</h2>
              <p className="text-sm text-white/80">Besoin d'un chauffeur, d'un service, d'un emploi ? Publiez gratuitement ou trouvez près de chez vous.</p></div>
            <div className="flex gap-2"><Link href="/petites-annonces" className="btn btn-sm press bg-white text-ink">Voir les annonces</Link>
              <Link href="/petites-annonces/nouvelle" className="btn btn-sm btn-primary press">Publier</Link></div>
          </div>
          {classifieds.length > 0 && <ul className="mt-4 grid gap-2 text-ink md:grid-cols-2">{classifieds.map((c) => <li key={c.id}><ClassifiedCard c={c} /></li>)}</ul>}
        </div>
      </section>

      {trending.items.length > 0 && <Section title={t(lang, "trending")} href="/explorer?tri=popular"><ProductRail items={trending.items} trust={trust} priority /></Section>}
      {newest.items.length > 0
        ? <Section title={t(lang, "newest")} href="/explorer?tri=newest"><ProductGrid items={newest.items} trust={trust} /></Section>
        : <section className="container-page mt-10 text-center"><p className="text-slate">Les premières boutiques s&apos;installent.</p>
            <Link href="/vendre" className="btn btn-primary press mt-4">Ouvrir ma boutique</Link></section>}
    </>
  );
}
