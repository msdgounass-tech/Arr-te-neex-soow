import Link from "next/link";
import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { promoItems } from "@/lib/promo";
import { SocialPromoKit } from "@/components/meta/SocialPromoKit";
import { Icon } from "@/components/ui/Icon";

export const metadata = { title: "Instagram" };

export default async function Page({ searchParams }: { searchParams: Promise<{ produit?: string }> }) {
  const { shop } = await requireShop();
  const q = await searchParams;
  const items = await promoItems(await supabaseServer(), shop, q.produit);
  return (
    <div className="space-y-6">
      <header className="flex items-center gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white"><Icon name="instagram" size={24} /></span>
        <div><h1 className="text-2xl font-bold md:text-3xl">Instagram</h1>
          <p className="text-sm text-slate">Faites la publicité de votre boutique ou d'un produit sur votre propre compte Instagram, en 3 étapes.</p></div>
      </header>
      <SocialPromoKit items={items} shopName={shop.name} platform="instagram" />
      <p className="text-sm text-slate">Besoin d'une légende accrocheuse ? <Link href="/vendeur/ia/publicite" className="link">Shoppy AI rédige vos textes de pub</Link>.</p>
    </div>
  );
}
