import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { formatPrice } from "@/lib/format";
import { CL_KINDS, clCategory, type Classified } from "@/lib/classifieds";

const ago = (d: string) => {
  const h = Math.floor((Date.now() - new Date(d).getTime()) / 3_600_000);
  return h < 1 ? "à l'instant" : h < 24 ? `il y a ${h} h` : `il y a ${Math.floor(h / 24)} j`;
};

/** Carte d'une petite annonce (liste et accueil). */
export function ClassifiedCard({ c }: { c: Classified }) {
  const cat = clCategory(c.category);
  return (
    <Link href={`/petites-annonces/${c.id}`} className="card press flex h-full gap-3 p-4 hover:border-[#cfd3db]">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-orange-soft text-orange-text" aria-hidden="true"><Icon name={cat.icon} size={22} /></span>
      <span className="min-w-0 flex-1">
        <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${c.kind === "demande" ? "bg-ink text-white" : "bg-mist text-ink"}`}>{CL_KINDS[c.kind]}</span>
        <b className="mt-1 block leading-snug">{c.title}</b>
        <span className="mt-0.5 line-clamp-2 block text-sm text-slate">{c.body}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate">
          <span className="inline-flex items-center gap-1"><Icon name="map-pin" size={12} />{c.city ? `${c.city}, ` : ""}{c.region}</span>
          {c.budget ? <span className="font-semibold text-ink">{c.kind === "demande" ? "Budget " : ""}{formatPrice(c.budget)}</span> : null}
          <span>{ago(c.created_at)}</span>
        </span>
      </span>
    </Link>
  );
}
