import Link from "next/link";
import { ProductGrid, ProductRail } from "@/components/product/ProductCard";
import { SearchLauncher } from "@/components/search/SearchLauncher";
import { AnnouncementCarousel, type Announcement } from "@/components/home/AnnouncementCarousel";
import { CartReminder } from "@/components/cart/CartReminder";
import { Icon } from "@/components/ui/Icon";
import { NicheGrid, type NicheTile } from "@/components/home/NicheGrid";
import { ForYou } from "@/components/home/ForYou";
import { getCategories, getDomains, getFeaturedProducts, getFlashProducts, getProductCardsByIds, getTrustMap, searchProducts } from "@/lib/queries";
import { SponsoredTracker } from "@/components/home/SponsoredRail";
import { ProductCard } from "@/components/product/ProductCard";
import { supabasePublic } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/env";
import { NICHES, nicheHref } from "@/lib/niches";
import type { Trust } from "@/lib/types";
import { cookies } from "next/headers";
import { readLang, t } from "@/lib/i18n";

export const revalidate = 60;


function Section({ title, href, children, icon, note }: { title: string; href?: string; children: React.ReactNode; icon?: string; note?: string }) {
  return (
    <section className="container-page mt-8">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 className="section-title flex items-center gap-1.5 text-lg md:text-xl">{icon && <Icon name={icon} size={20} filled className="text-orange-strong" />}{title}
          {note && <span className="ml-1 rounded-full bg-mist px-2 py-0.5 text-[11px] font-semibold text-slate">{note}</span>}</h2>
        {href && <Link href={href} className="link inline-flex min-h-10 shrink-0 items-center gap-0.5 text-sm">Tout voir <Icon name="chevron-right" size={16} /></Link>}
      </div>
      {children}
    </section>
  );
}

export default async function HomePage() {
  const lang = readLang((await cookies()).get("lang")?.value);
  const [domains, categories, trending, newest, { data: ads }, { data: activity }, flash, featured, { data: spons }] = await Promise.all([
    getDomains(), getCategories(),
    searchProducts({ sort: "popular", perPage: 10, available: true }),
    searchProducts({ sort: "newest", perPage: 12 }),
    isSupabaseConfigured ? supabasePublic().from("home_announcements").select("id, title, subtitle, href, emoji").eq("active", true).order("position").limit(6)
      : Promise.resolve({ data: [] }),
    isSupabaseConfigured ? supabasePublic().rpc("niche_activity") : Promise.resolve({ data: [] }),
    getFlashProducts(10), getFeaturedProducts(10),
    isSupabaseConfigured ? supabasePublic().rpc("sponsored_products", { p_category: null, p_limit: 8 }) : Promise.resolve({ data: [] }),
  ]);
  const sponsoredRows = (spons ?? []) as { campaign_id: string; product_id: string }[];
  const sponsoredCards = await getProductCardsByIds(sponsoredRows.map((r) => r.product_id));
  const sponsored = sponsoredRows.map((r) => ({ campaign: r.campaign_id, card: sponsoredCards.find((c) => c.id === r.product_id) }))
    .filter((x): x is { campaign: string; card: (typeof sponsoredCards)[number] } => Boolean(x.card));
  const trust: Record<string, Trust> = await getTrustMap([...trending.items, ...newest.items, ...flash, ...featured, ...sponsoredCards].map((p) => p.shop.id));
  // « Tendance » en 1er, « À la recherche d'emploi » en 2e (fixes), puis tri par ce qui marche le plus
  // (consultations, paniers, commandes sur 30 jours).
  const score = new Map(((activity ?? []) as { kind: string; slug: string; score: number }[]).map((a) => [`${a.kind}:${a.slug}`, Number(a.score)]));
  const scoreOf = (n: (typeof NICHES)[number]) => n.pin ? Infinity : score.get(n.domain ? `domain:${n.domain}` : `category:${n.category}`) ?? 0;
  const niches = NICHES.map((n, i) => ({ ...n, i, href: nicheHref(n, domains, categories) })).filter((n) => n.href)
    .sort((a, b) => (a.pin ?? 99) - (b.pin ?? 99) || scoreOf(b) - scoreOf(a) || a.i - b.i);
  const announcements = (ads ?? []) as Announcement[];
  // Annonces et location : deux cases parmi les catégories (icônes 3D), placées après les catégories de produits.
  const tiles: NicheTile[] = [...niches.map((n) => ({ key: n.label, label: n.label, image: n.image, href: n.href!, pin: n.pin })),
    { key: "annonces", label: "Annonces", image: "/images/icons3d/mega.webp", href: "/petites-annonces" },
    { key: "location", label: "Location", image: "/images/icons3d/key.webp", href: "/location" }];

  return (
    <>
      {/* Haut de page : l'orange descend du haut jusqu'au début des catégories, où il se fond dans le blanc. */}
      <section className="bg-[linear-gradient(180deg,#f26b1d_0%,#f58a45_34%,#f9b07e_58%,#fdd9bf_80%,#fff3ea_93%,#ffffff_100%)] pb-6 pt-5 md:pb-8 md:pt-8">
        <div className="container-page">
          <h1 className="sr-only">Shoppy by MSD — acheter auprès des boutiques du Sénégal</h1>
          <div className="mx-auto max-w-2xl"><SearchLauncher placeholder={t(lang, "search_hint")} /></div>
          {announcements.length > 0 && <AnnouncementCarousel items={announcements} />}
        </div>
      </section>

      <CartReminder />

      <section aria-label="Catégories" className="container-page mt-1">
        <NicheGrid items={tiles} />
      </section>
      <ForYou nicheHrefs={Object.fromEntries(tiles.map((n) => [n.key, n.href]))} />

      {flash.length > 0 && <Section title="Ventes flash" icon="bolt" href="/ventes-flash"><ProductRail items={flash} trust={trust} /></Section>}
      {featured.length > 0 && <Section title="À la une" note="Mis en avant par les boutiques"><ProductRail items={featured} trust={trust} /></Section>}
      {trending.items.length > 0 && <Section title={t(lang, "trending")} href="/explorer?tri=popular"><ProductRail items={trending.items} trust={trust} priority /></Section>}
      {sponsored.length > 0 && <Section title="Sélection sponsorisée" note="Sponsorisé">
        <SponsoredTracker campaigns={sponsored.map((x) => x.campaign)}>
          <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 lg:grid-cols-5">
            {sponsored.map(({ campaign, card }) => <li key={campaign} data-campaign={campaign} className="w-[44vw] max-w-[220px] shrink-0 snap-start md:w-auto md:max-w-none"><ProductCard p={card} trust={trust[card.shop.id]} /></li>)}
          </ul>
        </SponsoredTracker></Section>}
      {newest.items.length > 0
        ? <Section title={t(lang, "newest")} href="/explorer?tri=newest"><ProductGrid items={newest.items} trust={trust} /></Section>
        : <section className="container-page mt-10 text-center"><p className="text-slate">Les premières boutiques s&apos;installent.</p>
            <Link href="/vendre" className="btn btn-primary press mt-4">Ouvrir ma boutique</Link></section>}
    </>
  );
}
