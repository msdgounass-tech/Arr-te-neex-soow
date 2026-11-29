import type { Metadata } from "next";
import { SearchHub } from "@/components/search/SearchHub";
import { ProductRail } from "@/components/product/ProductCard";
import { getCategories, getDomains, getTrustMap, searchProducts } from "@/lib/queries";
import { NICHES, nicheHref } from "@/lib/niches";
import { supabasePublic } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Rechercher", robots: { index: false } };
export const revalidate = 300;

export default async function SearchPage() {
  const [{ data }, trending, domains, categories] = await Promise.all([
    isSupabaseConfigured ? supabasePublic().rpc("trending_searches", { p_limit: 12 }) : Promise.resolve({ data: [] }),
    searchProducts({ sort: "popular", perPage: 10, available: true }), getDomains(), getCategories(),
  ]);
  const niches = NICHES.map((n) => ({ label: n.label, image: n.image, href: nicheHref(n, domains, categories) })).filter((n): n is { label: string; image: string; href: string } => Boolean(n.href));
  const terms = ((data ?? []) as { term: string }[]).map((t) => t.term);
  const trust = await getTrustMap(trending.items.map((p) => p.shop.id));
  return (
    <div className="container-page max-w-3xl py-5 md:py-8">
      <h1 className="sr-only">Rechercher</h1>
      <SearchHub trending={terms} niches={niches} />
      {trending.items.length > 0 && (
        <section className="mt-8"><h2 className="mb-3 text-sm font-semibold text-slate">Produits tendance</h2><ProductRail items={trending.items} trust={trust} /></section>
      )}
    </div>
  );
}
