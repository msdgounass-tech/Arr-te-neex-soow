"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatPrice } from "@/lib/format";

type Stats = { count: number; min: number | null; max: number | null; median: number | null };

/** Prix observés sur Shoppy dans la catégorie choisie (prix publics d'autres boutiques actives). Indicatif : le vendeur décide. */
export function PriceHint({ categoryId, price }: { categoryId: string; price: string }) {
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => {
    if (!categoryId) { setS(null); return; }
    let alive = true;
    void supabaseBrowser().rpc("category_price_stats", { p_category: Number(categoryId) }).then(({ data }: { data: unknown }) => { if (alive) setS((data as Stats) ?? null); });
    return () => { alive = false; };
  }, [categoryId]);
  if (!s || !s.count || s.median == null) return categoryId ? <p className="hint">Pas encore d'autres offres dans cette catégorie pour comparer le prix.</p> : null;
  const p = Number(price); const med = Math.round(s.median);
  const pos = p > 0 ? Math.round(((p - med) / med) * 100) : null;
  return (
    <p className="hint">Sur Shoppy, cette catégorie se vend entre <b>{formatPrice(s.min!)}</b> et <b>{formatPrice(s.max!)}</b> (prix médian {formatPrice(med)}, {s.count} offre{s.count > 1 ? "s" : ""}).
      {pos != null && <> Votre prix est {Math.abs(pos) <= 5 ? "dans la moyenne" : `${Math.abs(pos)} % ${pos > 0 ? "au-dessus" : "en dessous"}`}.</>} Le prix reste votre choix.</p>
  );
}
