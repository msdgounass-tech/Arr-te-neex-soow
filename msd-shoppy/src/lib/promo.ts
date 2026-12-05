import "server-only";
import { SITE } from "@/lib/site";
import type { Shop } from "@/lib/types";
import type { PromoItem } from "@/components/meta/SocialPromoKit";
import type { supabaseServer } from "@/lib/supabase/server";

/** Boutique + produits publiés (vraies données) pour les kits de publicité ; `produit` présélectionne un produit. */
export async function promoItems(sb: Awaited<ReturnType<typeof supabaseServer>>, shop: Shop, produit?: string): Promise<PromoItem[]> {
  const { data } = await sb.from("products").select("id, slug, title, price, images:product_images(url, position)").eq("shop_id", shop.id).eq("status", "published").order("updated_at", { ascending: false }).limit(100);
  const shopItem: PromoItem = { key: "boutique", kind: "shop", title: shop.name, url: `${SITE.url}/b/${shop.slug}`, image: shop.logo_url ?? shop.cover_url };
  const prods: PromoItem[] = ((data ?? []) as { id: string; slug: string; title: string; price: number; images: { url: string; position: number }[] }[])
    .map((p) => ({ key: p.id, kind: "product", title: p.title, price: p.price, url: `${SITE.url}/p/${p.slug}`, image: [...(p.images ?? [])].sort((a, b) => a.position - b.position)[0]?.url ?? null }));
  const chosen = prods.find((p) => p.key === produit);
  return chosen ? [chosen, shopItem, ...prods.filter((p) => p !== chosen)] : [shopItem, ...prods];
}
