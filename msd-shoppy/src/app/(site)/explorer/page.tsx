import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { headers } from "next/headers";
import { clientIp, fingerprint } from "@/lib/rate-limit";
import { HeaderSearch } from "@/components/layout/HeaderSearch";
import { ExploreToolbar } from "@/components/explore/Filters";
import { ProductGrid } from "@/components/product/ProductCard";
import { ShopCard } from "@/components/shop/ShopCard";
import { EmptyState } from "@/components/ui/bits";
import { understand } from "@/lib/smart-search";
import { alternatives } from "@/lib/synonyms";
import { getCategories, getDomains, getRegions, getTrustMap, logSearch, searchProducts, searchShops, type SearchParams } from "@/lib/queries";

type Params = Record<string, string | undefined>;
const num = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
const PER_PAGE = 24;

export async function generateMetadata({ searchParams }: { searchParams: Promise<Params> }): Promise<Metadata> {
  const { q } = await searchParams;
  return { title: q ? `« ${q} »` : "Explorer le catalogue", description: "Recherchez parmi les produits et les boutiques de Shoppy by MSD." };
}

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const view = sp.vue === "boutiques" ? "boutiques" : "produits";
  const page = Math.max(1, num(sp.page) ?? 1);
  const sort = (["relevance", "newest", "price_asc", "price_desc", "popular"] as const).find((s) => s === sp.tri);
  const query: SearchParams = {
    q: sp.q?.trim() || undefined, domain: num(sp.domaine), category: num(sp.categorie), min: num(sp.min), max: num(sp.max),
    region: sp.region || undefined, available: sp.dispo === "1" || undefined, sort, page, perPage: PER_PAGE,
  };
  const [domains, categories, regions] = await Promise.all([getDomains(), getCategories(), getRegions()]);
  // Recherche intelligente : « robe moins de 15 000 f à Thiès » → filtres prix, région, disponibilité (si non déjà choisis).
  const raw = query.q;
  const u = raw && sp.brut !== "1" ? understand(raw, regions.map((r) => r.name)) : null;
  if (u && u.chips.length) {
    query.q = u.q || undefined;
    query.max ??= u.max; query.min ??= u.min; query.region ??= u.region; query.available ??= u.available;
    if (!query.sort && u.sort) query.sort = u.sort;
  }
  const domainById = new Map(domains.map((d) => [d.id, d]));

  let content: React.ReactNode; let total = 0;
  if (view === "boutiques") {
    const shops = await searchShops(query.q, query.domain, query.region, 48);
    const shopTrust = await getTrustMap(shops.map((s) => s.id));
    total = shops.length;
    content = shops.length ? (
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{shops.map((s) => <li key={s.id}><ShopCard shop={s} domain={domainById.get(s.domain_id)} trust={shopTrust[s.id]} /></li>)}</ul>
    ) : <EmptyState icon="store" title="Aucune boutique ne correspond" text="Essayez un autre mot ou retirez des filtres." />;
  } else {
    const res = await searchProducts(query);
    total = res.total;
    // Demande non couverte : les recherches sont comptées pour Shoppy AI, avec une empreinte non réversible du visiteur
    // (jamais l'adresse IP) pour ignorer les répétitions et les abus.
    if (query.q && (query.page ?? 1) === 1) await logSearch(query.q, res.total, fingerprint(clientIp(await headers()))).catch(() => undefined);
    // Aucun résultat : variantes (synonymes, mots locaux, recherche élargie) essayées dans l'ordre, sans appel d'IA.
    let near: { q: string; items: typeof res.items } | null = null; let tried: string[] = [];
    if (!res.items.length && query.q) {
      tried = alternatives(query.q);
      for (const alt of tried.slice(0, 4)) {
        const r = await searchProducts({ ...query, q: alt, page: 1, perPage: 12 });
        if (r.items.length) { near = { q: alt, items: r.items }; break; }
      }
    }
    const trust = await getTrustMap([...res.items, ...(near?.items ?? [])].map((p) => p.shop.id));
    const pages = Math.ceil(res.total / PER_PAGE);
    const pageHref = (n: number) => { const p = new URLSearchParams(sp as Record<string, string>); p.set("page", String(n)); return `/explorer?${p}`; };
    content = res.items.length ? (
      <>
        <ProductGrid items={res.items} trust={trust} priorityCount={8} />
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-2">
            {page > 1 && <Link className="btn btn-secondary press" href={pageHref(page - 1)}>Précédent</Link>}
            <span className="px-3 text-sm text-slate">Page {page} sur {pages}</span>
            {page < pages && <Link className="btn btn-secondary press" href={pageHref(page + 1)}>Suivant</Link>}
          </nav>
        )}
      </>
    ) : near ? (
      <div className="space-y-4">
        <p className="rounded-2xl bg-mist p-4 text-sm">Aucun résultat exact pour « {query.q} ». Voici des produits proches pour <b>« {near.q} »</b>.</p>
        <ProductGrid items={near.items} trust={trust} priorityCount={4} />
        <SearchSuggestions tried={tried} domains={domains} />
      </div>
    ) : (
      <div className="space-y-5">
        <EmptyState title={query.q ? `Aucun résultat pour « ${query.q} »` : "Aucun produit pour ces filtres"}
          text={query.q ? "Ce produit n'est pas encore proposé sur Shoppy by MSD. Votre recherche est transmise aux vendeurs (de façon anonyme) pour les aider à compléter leur offre." : "Retirez un filtre ou élargissez la recherche."}
          action={{ href: "/explorer", label: "Voir tout le catalogue" }} />
        <SearchSuggestions tried={tried} domains={domains} />
      </div>
    );
  }

  return (
    <div className="container-page py-5 md:py-8">
      <h1 className="sr-only">Explorer</h1>
      <div className="md:hidden"><HeaderSearch /></div>
      {raw && <p className="mt-4 text-lg font-semibold md:mt-0">Résultats pour « {query.q ?? raw} »</p>}
      {sp.photo && <p className="mt-1 flex items-center gap-1.5 text-sm text-slate"><Icon name="image" size={16} /> Recherche par photo : {sp.photo.slice(0, 120)}. Modifiez la recherche si besoin.</p>}
      {u && u.chips.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm"><span className="text-slate">Shoppy a compris :</span>
          {u.chips.map((c) => <span key={c} className="rounded-full bg-orange-soft px-2.5 py-0.5 font-medium text-orange-text">{c}</span>)}
          <Link href={`/explorer?q=${encodeURIComponent(raw!)}&brut=1`} className="link">Chercher le texte exact</Link></p>
      )}
      <div className="mt-4"><ExploreToolbar domains={domains} categories={categories} regions={regions} total={total} view={view} params={Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === "string" && v)) as Record<string, string>} /></div>
      <div className="mt-5">{content}</div>
    </div>
  );
}

/** Pistes après une recherche infructueuse : autres formulations, puis les grands rayons. */
function SearchSuggestions({ tried, domains }: { tried: string[]; domains: { id: number; name: string }[] }) {
  return (
    <section className="space-y-3">
      {tried.length > 0 && <div><h2 className="mb-2 text-sm font-semibold">Essayez aussi</h2>
        <div className="flex flex-wrap gap-2">{tried.map((t) => <Link key={t} href={`/explorer?q=${encodeURIComponent(t)}`} className="chip press">{t}</Link>)}</div></div>}
      <div><h2 className="mb-2 text-sm font-semibold">Parcourir les rayons</h2>
        <div className="flex flex-wrap gap-2">{domains.slice(0, 8).map((d) => <Link key={d.id} href={`/explorer?domaine=${d.id}`} className="chip press">{d.name}</Link>)}</div></div>
    </section>
  );
}
