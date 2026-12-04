import Link from "next/link";
import { ProductCard } from "@/components/product/ProductCard";
import { FlashCountdown } from "@/components/product/FlashCountdown";
import { Icon } from "@/components/ui/Icon";
import { getFlashProducts, getTrustMap } from "@/lib/queries";

export const revalidate = 30;
export const metadata = {
  title: "Ventes flash",
  description: "Les remises limitées dans le temps des boutiques Shoppy by MSD, avec le temps restant pour chaque offre.",
};

export default async function FlashSalesPage() {
  const items = await getFlashProducts(60);
  const trust = await getTrustMap(items.map((p) => p.shop.id));
  return (
    <>
      <section className="relative overflow-hidden bg-gradient-to-br from-[#d9400c] via-orange-strong to-[#f8a25c] text-white">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        <div className="container-page relative py-7 md:py-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur"><Icon name="bolt" size={14} filled /> Offres limitées dans le temps</span>
          <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight md:text-4xl">Ventes flash</h1>
          <p className="mt-1 max-w-xl text-sm text-white/90 md:text-base">Uniquement des produits en vente flash, en ce moment. Le prix remisé est garanti par Shoppy jusqu'à la fin du compte à rebours.</p>
        </div>
      </section>
      <section className="container-page mt-5">
        {items.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {items.map((p, i) => (
              <li key={p.id} className="flex flex-col gap-1.5">
                <ProductCard p={p} trust={trust[p.shop.id]} priority={i < 4} />
                {p.flash_ends_at && <span className="inline-flex items-center justify-center gap-1 rounded-full bg-orange-soft px-2 py-1 text-[11px] font-semibold text-orange-text">
                  <Icon name="clock" size={12} /><FlashCountdown endsAt={p.flash_ends_at} compact /></span>}
              </li>))}
          </ul>
        ) : (
          <div className="flex flex-col items-center rounded-3xl border border-dashed border-line px-6 py-14 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-orange-soft text-orange-text"><Icon name="bolt" size={28} /></span>
            <h2 className="mt-4 font-semibold">Aucune vente flash en ce moment</h2>
            <p className="mt-1 max-w-sm text-sm text-slate">Revenez bientôt : les boutiques lancent régulièrement de nouvelles offres limitées.</p>
            <Link href="/explorer" className="btn btn-secondary press mt-5">Explorer les produits</Link>
          </div>
        )}
        <p className="mt-6 text-center text-xs text-slate">Vous vendez ? <Link href="/vendre" className="link">Lancez votre propre vente flash</Link>.</p>
      </section>
    </>
  );
}
