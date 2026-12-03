import Link from "next/link";
import { supabasePublic } from "@/lib/supabase/public";
import { searchProducts } from "@/lib/queries";
import { formatPrice } from "@/lib/format";
import { Icon } from "@/components/ui/Icon";
import { FadeImage } from "@/components/motion/FadeImage";

const enc = encodeURIComponent;

/**
 * Produits gagnants en cases : photo, prix, boutique, lien direct vers la fiche et liens de recherche externes préremplis.
 * Classement sur les données réelles de Shoppy (commandes 90 j, favoris de vrais comptes, ajouts au panier et consultations 30 j).
 */
export async function WinningProducts({ domainId, limit = 12 }: { domainId: number | null; limit?: number }) {
  const { items } = await searchProducts({ sort: "popular", perPage: limit, ...(domainId ? { domain: domainId } : {}) });
  if (!items.length) return (
    <section className="card p-5"><h3 className="font-semibold">Produits gagnants</h3>
      <p className="mt-1 text-sm text-slate">Pas encore de produit publié dans ce secteur.</p></section>
  );
  const scores = await Promise.all(items.map(async (p) => Number((await supabasePublic().rpc("product_popularity", { p_product: p.id })).data ?? 0)));
  const ranked = items.map((p, i) => ({ p, score: scores[i] })).sort((a, b) => b.score - a.score);
  const quiet = ranked.every((r) => r.score === 0);
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h3 className="font-semibold">Produits gagnants {domainId ? "de votre secteur" : "de la marketplace"}</h3>
          <p className="mt-1 text-xs text-slate">{quiet ? "Pas encore assez d'activité : classement provisoire, il se précisera avec les premières visites et commandes."
            : "Classés selon les commandes (90 j), les favoris, les ajouts au panier et les consultations (30 j) réellement mesurés sur Shoppy."}</p></div>
        <Link href={`/explorer?tri=popular${domainId ? `&domaine=${domainId}` : ""}`} className="link text-sm">Tout voir</Link>
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {ranked.map(({ p }, i) => (
          <li key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
            <Link href={`/p/${p.slug}`} className="press group block">
              <div className="relative aspect-square bg-mist">
                {p.image ? <FadeImage src={p.image.url} alt={p.title} fill sizes="(min-width: 1024px) 18vw, (min-width: 640px) 30vw, 46vw" className="object-cover" />
                  : <div className="grid h-full place-items-center text-slate"><Icon name="image" size={28} /></div>}
                <span className="absolute left-2 top-2 rounded-full bg-ink/85 px-2 py-0.5 text-xs font-bold text-white">#{i + 1}</span>
                {p.shop.is_demo && <span className="absolute right-2 top-2 rounded bg-white/90 px-1.5 text-[10px] font-semibold text-slate">Démo</span>}
              </div>
              <div className="p-2.5">
                <p className="line-clamp-2 text-sm font-medium leading-snug">{p.title}</p>
                <p className="mt-1 font-display font-bold text-orange-text">{formatPrice(p.price)}</p>
                <p className="truncate text-xs text-slate">{p.shop.name}</p>
              </div>
            </Link>
            <div className="mt-auto space-y-1.5 border-t border-line p-2.5">
              <Link href={`/p/${p.slug}`} className="btn btn-sm btn-primary press w-full">Voir le produit</Link>
              <div className="grid grid-cols-2 gap-1" aria-label={`Rechercher « ${p.title} » ailleurs`}>
                <a className="press truncate rounded-lg bg-mist px-1.5 py-1 text-center text-[11px] font-medium text-ink hover:bg-line" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/search?tbm=isch&q=${enc(p.title)}`}>Images</a>
                <a className="press truncate rounded-lg bg-mist px-1.5 py-1 text-center text-[11px] font-medium text-ink hover:bg-line" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/search?tbm=shop&gl=sn&q=${enc(p.title)}`}>Prix en ligne</a>
                <a className="press truncate rounded-lg bg-mist px-1.5 py-1 text-center text-[11px] font-medium text-ink hover:bg-line" target="_blank" rel="noopener noreferrer" href={`https://trends.google.com/trends/explore?geo=SN&q=${enc(p.title.split(" ").slice(0, 3).join(" "))}`}>Tendance</a>
                <a className="press truncate rounded-lg bg-mist px-1.5 py-1 text-center text-[11px] font-medium text-ink hover:bg-line" target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=SN&q=${enc(p.title.split(" ").slice(0, 3).join(" "))}&search_type=keyword_unordered`}>Pubs Facebook</a>
              </div>
            </div>
          </li>))}
      </ul>
      <p className="mt-3 text-xs text-slate">Les liens « Images », « Prix en ligne », « Tendance » et « Pubs Facebook » ouvrent Google et la bibliothèque publicitaire de Meta avec la recherche déjà remplie : aucune donnée n'en est importée. <Link href="/vendeur/produits/nouveau" className="link">Ajouter un produit similaire</Link></p>
    </section>
  );
}
