import Link from "next/link";
import type { ProductCardData, Trust } from "@/lib/types";
import { formatPrice } from "@/lib/format";
import { FadeImage } from "@/components/motion/FadeImage";
import { FavoriteButton } from "./FavoriteButton";
import { Icon } from "@/components/ui/Icon";
import { flashActive, flashUnit } from "@/lib/flash";

export function ProductCard({ p, trust, priority = false }: { p: ProductCardData; trust?: Trust; priority?: boolean }) {
  const flash = flashActive(p);
  const price = flash ? flashUnit(p.price, p) : p.price;
  // Prix barré : prix normal pendant une vente flash, sinon l'ancien prix indiqué par le vendeur.
  const before = flash ? p.price : p.compare_at_price;
  const discount = before && before > price ? Math.round((1 - price / before) * 100) : 0;
  return (
    <article className="card-interactive group overflow-hidden rounded-2xl border border-line/80 bg-white">
      <Link href={`/p/${p.slug}`} className="block">
        <div className="relative aspect-square overflow-hidden bg-mist">
          {p.image ? (
            <FadeImage src={p.image.url} alt={p.title} fill sizes="(min-width: 1024px) 22vw, (min-width: 768px) 30vw, 48vw"
              priority={priority} className="card-zoom object-cover" />
          ) : (
            <div className="grid h-full place-items-center text-slate"><Icon name="image" size={32} /></div>
          )}
          {p.rent_enabled && <span className="absolute bottom-2 left-2 z-[1] rounded-full bg-ink px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">{p.sale_enabled === false ? "À louer" : "Vente ou location"}</span>}
          {flash ? (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#e2470f] to-orange-strong px-2.5 py-1 text-xs font-bold text-white shadow-sm">
              <Icon name="bolt" size={12} filled /> Flash −{p.flash_percent} %</span>
          ) : discount > 0 && <span className="absolute left-2 top-2 rounded-full bg-orange-strong px-2.5 py-1 text-xs font-bold text-white shadow-sm">−{discount} %</span>}
          {p.availability === "out_of_stock" && <span className="absolute inset-x-2 bottom-2 rounded-full bg-ink/85 py-1 text-center text-xs font-semibold text-white">Rupture de stock</span>}
          {p.availability === "on_order" && <span className="absolute inset-x-2 bottom-2 rounded-full bg-white/95 py-1 text-center text-xs font-semibold text-ink shadow-sm">Sur commande</span>}
        </div>
        <div className="px-2.5 pb-2.5 pt-2">
          <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-snug">{p.title}</h3>
          {p.sale_enabled === false && p.rent_enabled ? (
            <p className="mt-1"><span className="font-display text-[1.05rem] font-bold tracking-tight text-orange-text">{formatPrice(p.rent_price)}</span><span className="text-xs text-slate"> / {p.rent_unit}</span></p>
          ) : (
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="font-display text-[1.05rem] font-bold tracking-tight text-orange-text">{formatPrice(price)}</span>
              {discount > 0 && <s className="text-xs text-slate">{formatPrice(before)}</s>}
            </p>)}
          {p.rent_enabled && p.sale_enabled !== false && <p className="text-[11px] font-semibold text-ink">ou à louer {formatPrice(p.rent_price)} / {p.rent_unit}</p>}
          <p className="mt-1 flex items-center gap-1 truncate text-xs text-slate">
            <span className="truncate">{p.shop.name}</span>
            {p.shop.is_demo && <span className="shrink-0 rounded bg-mist px-1 text-[10px] font-semibold text-slate">Démo</span>}
            {trust && trust.reviews_count > 0 && trust.average_rating != null && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-ink"><Icon name="star" size={12} filled className="text-orange" />{trust.average_rating}</span>
            )}
            {trust?.verified && <Icon name="badge" size={13} className="shrink-0 text-success" title="Boutique vérifiée" />}
          </p>
        </div>
      </Link>
      <FavoriteButton productId={p.id} shopId={p.shop.id} />
    </article>
  );
}

export function ProductGrid({ items, trust = {}, priorityCount = 0 }: { items: ProductCardData[]; trust?: Record<string, Trust>; priorityCount?: number }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((p, i) => <li key={p.id}><ProductCard p={p} trust={trust[p.shop.id]} priority={i < priorityCount} /></li>)}
    </ul>
  );
}

export function ProductRail({ items, trust = {}, priority = false }: { items: ProductCardData[]; trust?: Record<string, Trust>; priority?: boolean }) {
  return (
    <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 lg:grid-cols-5">
      {items.map((p, i) => <li key={p.id} className="w-[44vw] max-w-[220px] shrink-0 snap-start md:w-auto md:max-w-none"><ProductCard p={p} trust={trust[p.shop.id]} priority={priority && i < 3} /></li>)}
    </ul>
  );
}
