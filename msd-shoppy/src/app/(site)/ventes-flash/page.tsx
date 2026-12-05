import Link from "next/link";
import { ProductCard } from "@/components/product/ProductCard";
import { FlashCountdown } from "@/components/product/FlashCountdown";
import { Icon } from "@/components/ui/Icon";
import { getFlashProducts, getTrustMap } from "@/lib/queries";
import { ClassifiedCard } from "@/components/classifieds/ClassifiedCard";
import { CL_COLUMNS, type Classified } from "@/lib/classifieds";
import { supabasePublic } from "@/lib/supabase/public";

export const revalidate = 30;
export const metadata = {
  title: "Ventes flash",
  description: "Les remises limitées dans le temps des boutiques Shoppy by MSD, avec le temps restant pour chaque offre.",
};

export default async function FlashSalesPage() {
  const items = await getFlashProducts(60);
  const [trust, { data: cl }] = await Promise.all([getTrustMap(items.map((p) => p.shop.id)),
    supabasePublic().from("classifieds").select(CL_COLUMNS).eq("status", "published").gt("flash_ends_at", new Date().toISOString()).order("flash_ends_at").limit(40)]);
  const people = (cl ?? []) as Classified[];
  return (
    <>
      <section className="relative overflow-hidden bg-gradient-to-br from-[#d9400c] via-orange-strong to-[#f8a25c] text-white">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        <div className="container-page relative py-5 md:py-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur"><Icon name="bolt" size={14} filled /> Offres limitées dans le temps</span>
          <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight md:text-4xl">Ventes flash</h1>
        </div>
      </section>
      <section className="container-page mt-5">
        {items.length || people.length ? (<>
          {people.length > 0 && items.length > 0 && <h2 className="mb-3 font-semibold">Boutiques</h2>}
          {items.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {items.map((p, i) => (
              <li key={p.id} className="flex flex-col gap-1.5">
                <ProductCard p={p} trust={trust[p.shop.id]} priority={i < 4} />
                {p.flash_ends_at && <span className="inline-flex items-center justify-center gap-1 rounded-full bg-orange-soft px-2 py-1 text-[11px] font-semibold text-orange-text">
                  <Icon name="clock" size={12} /><FlashCountdown endsAt={p.flash_ends_at} compact /></span>}
              </li>))}
          </ul>)}
          {people.length > 0 && (<>
            <h2 className="mb-3 mt-8 font-semibold">Particuliers <span className="text-sm font-normal text-slate">· sans boutique, contact direct</span></h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {people.map((c) => (
                <li key={c.id} className="flex flex-col gap-1.5"><ClassifiedCard c={c} />
                  <span className="inline-flex items-center justify-center gap-1 rounded-full bg-orange-soft px-2 py-1 text-[11px] font-semibold text-orange-text">
                    <Icon name="clock" size={12} /><FlashCountdown endsAt={c.flash_ends_at!} compact /></span></li>))}
            </ul></>)}
        </>) : (
          <div className="flex flex-col items-center rounded-3xl px-6 py-14 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-orange-soft text-orange-text"><Icon name="bolt" size={28} /></span>
            <h2 className="mt-4 font-semibold">Aucune vente flash en ce moment</h2>
            <p className="mt-1 max-w-sm text-sm text-slate">Revenez bientôt : les boutiques lancent régulièrement de nouvelles offres limitées.</p>
            <Link href="/explorer" className="btn btn-secondary press mt-5">Explorer les produits</Link>
          </div>
        )}
        <p className="mt-6 text-center text-xs text-slate">Vous vendez ? <Link href="/petites-annonces/nouvelle?type=flash" className="link">Lancez votre vente flash, même sans boutique</Link>.</p>
      </section>
    </>
  );
}
