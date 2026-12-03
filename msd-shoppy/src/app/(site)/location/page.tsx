import type { Metadata } from "next";
import Link from "next/link";
import { supabasePublic } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/env";
import { getRentalProducts, getTrustMap } from "@/lib/queries";
import { ProductGrid } from "@/components/product/ProductCard";
import { ClassifiedCard } from "@/components/classifieds/ClassifiedCard";
import { Icon } from "@/components/ui/Icon";
import type { Classified } from "@/lib/classifieds";

export const metadata: Metadata = { title: "Location", description: "Louez voitures, sono, tentes, tenues de cérémonie, bagages et matériel auprès des boutiques et des particuliers." };

export default async function RentalHubPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const [products, cls] = await Promise.all([getRentalProducts(24, q),
    isSupabaseConfigured ? supabasePublic().rpc("search_classifieds_v2", { p_q: q?.slice(0, 80) || null, p_limit: 12, p_rental: true }) : Promise.resolve({ data: [] })]);
  const ads = ((cls as { data: unknown }).data ?? []) as Classified[];
  const trust = await getTrustMap(products.map((p) => p.shop.id));
  return (
    <div className="container-page max-w-6xl py-6 md:py-10">
      <h1 className="text-2xl font-bold md:text-3xl">Location</h1>
      <p className="mt-1 text-slate">Voitures, sono, tentes, chaises, tenues de cérémonie, bagages, outils… Louez auprès des boutiques ou des particuliers.</p>
      <form action="/location" role="search" className="card mt-5 flex gap-2 p-3">
        <label className="sr-only" htmlFor="loc-q">Que voulez-vous louer ?</label>
        <input id="loc-q" name="q" defaultValue={q} maxLength={80} placeholder="Ex. sono, voiture, tente, robe de mariée" className="field" />
        <button type="submit" className="btn btn-primary press shrink-0"><Icon name="search" size={18} /> Chercher</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/petites-annonces/nouvelle" className="btn btn-sm btn-secondary press"><Icon name="plus" size={16} /> Mettre un objet en location</Link>
        <Link href="/vendre" className="btn btn-sm btn-secondary press"><Icon name="store" size={16} /> Louer avec ma boutique</Link>
      </div>

      <section className="mt-8" aria-labelledby="loc-shops">
        <h2 id="loc-shops" className="mb-3 text-lg font-bold">Dans les boutiques</h2>
        {products.length ? <ProductGrid items={products} trust={trust} />
          : <p className="card p-5 text-sm text-slate">Aucun produit à louer {q ? "pour cette recherche" : "pour l'instant"}. Les boutiques peuvent activer « À louer » sur leurs produits.</p>}
      </section>
      <section className="mt-8" aria-labelledby="loc-ads">
        <div className="mb-3 flex items-end justify-between gap-2"><h2 id="loc-ads" className="text-lg font-bold">Entre particuliers</h2>
          <Link href="/petites-annonces?type=location" className="text-sm font-semibold text-orange-text">Tout voir</Link></div>
        {ads.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{ads.map((c) => <li key={c.id}><ClassifiedCard c={c} /></li>)}</ul>
          : <p className="card p-5 text-sm text-slate">Aucune annonce de location {q ? "pour cette recherche" : "pour l'instant"}. <Link href="/petites-annonces/nouvelle" className="link">Publier la vôtre</Link></p>}
      </section>
      <p className="mt-8 text-xs text-slate">Avant de louer : vérifiez l'état de l'objet avec le loueur, convenez par écrit de la caution et de la date de retour, et ne payez jamais d'avance une personne que vous n'avez pas rencontrée.</p>
    </div>
  );
}
