import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { FadeImage } from "@/components/motion/FadeImage";
import { formatPrice } from "@/lib/format";
import { clKind, clCategory, clFlash, type Classified } from "@/lib/classifieds";

const ago = (d: string) => {
  const h = Math.floor((Date.now() - new Date(d).getTime()) / 3_600_000);
  return h < 1 ? "à l'instant" : h < 24 ? `il y a ${h} h` : `il y a ${Math.floor(h / 24)} j`;
};

/** Case d'une petite annonce : photo (ou pictogramme de la catégorie), type, titre, lieu, budget. */
export function ClassifiedCard({ c }: { c: Classified }) {
  const cat = clCategory(c.category);
  const img = c.images?.[0];
  const flash = clFlash(c);
  return (
    <Link href={`/petites-annonces/${c.id}`} className="card-interactive group flex h-full flex-col overflow-hidden rounded-2xl border border-line/80 bg-white">
      <div className="relative aspect-[4/3] bg-orange-soft">
        {img ? <FadeImage src={img} alt={c.title} fill sizes="(min-width: 1024px) 24vw, (min-width: 640px) 33vw, 50vw" className="card-zoom object-cover" />
          : <div className="grid h-full place-items-center text-orange-text" aria-hidden="true"><Icon name={cat.icon} size={40} /></div>}
        <span className={`absolute left-2 top-2 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-sm ${flash || c.rent_unit ? "bg-orange-strong text-white" : c.kind === "demande" ? "bg-ink text-white" : "bg-white text-ink"}`}>{flash ? `Flash −${Math.round((1 - c.flash_price! / c.regular_price!) * 100)} %` : clKind(c)}</span>
        {c.is_demo && <span className="absolute right-2 top-2 rounded bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold text-slate shadow-sm">Démo</span>}
        {(c.images?.length ?? 0) > 1 && <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-ink/75 px-2 py-0.5 text-[11px] font-semibold text-white"><Icon name="image" size={12} />{c.images!.length}</span>}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-orange-text">{cat.label}</span>
        <b className="mt-0.5 line-clamp-2 text-sm leading-snug">{c.title}</b>
        {flash ? <span className="mt-1 flex flex-wrap items-baseline gap-x-1.5"><b className="font-display text-orange-text">{formatPrice(c.flash_price)}</b><s className="text-xs text-slate">{formatPrice(c.regular_price)}</s></span>
        : c.budget ? <span className="mt-1 font-display font-bold text-ink">{formatPrice(c.budget)}{c.rent_unit ? <span className="text-xs font-normal text-slate"> / {c.rent_unit}</span> : null}</span> : null}
        <span className="mt-auto flex items-center justify-between gap-2 pt-2 text-[11px] text-slate">
          <span className="inline-flex min-w-0 items-center gap-1 truncate"><Icon name="map-pin" size={12} />{c.city || c.region}</span>
          <span className="shrink-0">{ago(c.created_at)}</span>
        </span>
      </div>
    </Link>
  );
}
