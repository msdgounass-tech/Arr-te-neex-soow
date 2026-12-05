"use client";
import { SocialPromoKit, type PromoItem } from "@/components/meta/SocialPromoKit";

export type { PromoItem };
/** Kit Facebook (voir SocialPromoKit, partagé avec Instagram et TikTok). */
export function FacebookPromoKit({ items, shopName }: { items: PromoItem[]; shopName: string }) {
  return <SocialPromoKit items={items} shopName={shopName} platform="facebook" />;
}
