"use client";
import { useEffect, useState } from "react";
import { supabaseLazy } from "@/lib/supabase/lazy";
import { fetchCards } from "@/lib/cards-client";
import { readSearches, readViews } from "@/lib/search-history";
import { nicheTaps } from "@/lib/interests";
import { ProductRail } from "@/components/product/ProductCard";
import type { ProductCardData } from "@/lib/types";

const STOP = new Set(["avec", "pour", "dans", "sans", "chez", "de", "des", "les", "une", "pas", "sur", "plus", "moins", "taille", "couleur", "neuf", "neuve", "lot", "pack"]);
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * « Pour vous » : produits proposés d'après la navigation de CE visiteur (recherches, produits consultés,
 * catégories touchées), calculé dans son navigateur à partir de son historique local. Rien n'est envoyé ni stocké.
 */
export function ForYou({ nicheHrefs }: { nicheHrefs: Record<string, string> }) {
  const [items, setItems] = useState<ProductCardData[] | null>(null);
  useEffect(() => {
    const searches = readSearches(); const views = readViews(); const taps = nicheTaps();
    // Centres d'intérêt pondérés : recherches (×3, les plus récentes d'abord), mots des produits consultés (×1).
    const score = new Map<string, number>();
    searches.slice(0, 6).forEach((s, i) => score.set(norm(s), (score.get(norm(s)) ?? 0) + 3 * (6 - i)));
    views.slice(0, 8).forEach((v) => norm(v.title).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w)).slice(0, 3)
      .forEach((w) => score.set(w, (score.get(w) ?? 0) + 1)));
    const terms = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
    const topNiche = Object.entries(taps).sort((a, b) => b[1] - a[1])[0]?.[0];
    const nicheUrl = topNiche && nicheHrefs[topNiche] ? new URL(nicheHrefs[topNiche], "https://x").searchParams : null;
    if (!terms.length && !nicheUrl) return;
    const seen = new Set(views.map((v) => v.slug));
    void supabaseLazy().then((sb) => {
    const base = { p_domain: null, p_category: null, p_min_price: null, p_max_price: null, p_region: null, p_available: true, p_shop: null, p_offset: 0 };
    const calls = terms.map((t) => sb.rpc("search_products", { ...base, p_query: t, p_sort: "relevance", p_limit: 8 }));
    if (nicheUrl) calls.push(sb.rpc("search_products", { ...base, p_query: null, p_sort: "popular", p_limit: 8,
      p_domain: nicheUrl.get("domaine") ? Number(nicheUrl.get("domaine")) : null, p_category: nicheUrl.get("categorie") ? Number(nicheUrl.get("categorie")) : null }));
    void Promise.all(calls).then(async (res) => {
      // On alterne les résultats de chaque centre d'intérêt pour varier les propositions.
      const lists = res.map((r) => ((r.data ?? []) as { id: string }[]).map((x) => x.id));
      const ids: string[] = [];
      for (let i = 0; i < 8; i++) for (const l of lists) if (l[i] && !ids.includes(l[i])) ids.push(l[i]);
      const cards = (await fetchCards(ids.slice(0, 16))).filter((c) => !seen.has(c.slug)).slice(0, 10);
      setItems(cards);
    });
    });
  }, [nicheHrefs]);
  if (!items || items.length < 2) return null;
  return (
    <section className="container-page mt-8" aria-labelledby="pour-vous">
      <div className="mb-3"><h2 id="pour-vous" className="text-lg font-bold">Pour vous</h2>
        <p className="text-xs text-slate">D'après vos recherches et les produits que vous avez regardés (gardés uniquement sur cet appareil).</p></div>
      <ProductRail items={items} />
    </section>
  );
}
