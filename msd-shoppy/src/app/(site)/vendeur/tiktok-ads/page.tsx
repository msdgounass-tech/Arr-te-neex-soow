import Link from "next/link";
import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { promoItems } from "@/lib/promo";
import { SocialPromoKit } from "@/components/meta/SocialPromoKit";
import { Icon } from "@/components/ui/Icon";

export const metadata = { title: "TikTok Ads" };

export default async function Page({ searchParams }: { searchParams: Promise<{ produit?: string }> }) {
  const { shop } = await requireShop();
  const q = await searchParams;
  const items = await promoItems(await supabaseServer(), shop, q.produit);
  return (
    <div className="space-y-6">
      <header className="flex items-center gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-black text-white"><Icon name="tiktok" size={24} /></span>
        <div><h1 className="text-2xl font-bold md:text-3xl">TikTok Ads</h1>
          <p className="text-sm text-slate">Faites la publicité de votre boutique ou d'un produit sur votre propre compte TikTok, en 3 étapes.</p></div>
      </header>
      <SocialPromoKit items={items} shopName={shop.name} platform="tiktok" />
      <p className="text-sm text-slate">Pas d'idée de vidéo ? <Link href="/vendeur/ia/publicite" className="link">Shoppy AI écrit votre script TikTok</Link>.</p>
    </div>
  );
}
