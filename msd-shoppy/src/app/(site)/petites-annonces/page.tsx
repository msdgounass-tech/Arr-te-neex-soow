import type { Metadata } from "next";
import Link from "next/link";
import { supabasePublic } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/env";
import { getRegions } from "@/lib/queries";
import { Icon } from "@/components/ui/Icon";
import { ClassifiedCard } from "@/components/classifieds/ClassifiedCard";
import { CL_CATEGORIES, CL_KINDS, type Classified } from "@/lib/classifieds";

export const metadata: Metadata = { title: "Petites annonces", description: "Demandes et offres de services près de chez vous : chauffeurs, ménage, emplois, logements, cours…" };

const PER = 20;
type SP = { q?: string; categorie?: string; region?: string; type?: string; page?: string };

export default async function ClassifiedsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const cat = CL_CATEGORIES.some((c) => c.value === sp.categorie) ? sp.categorie! : null;
  const kind = sp.type === "demande" || sp.type === "offre" ? sp.type : null;
  const rental = sp.type === "location" ? true : null;
  const page = Math.max(1, Number(sp.page) || 1);
  const [regions, res] = await Promise.all([getRegions(), isSupabaseConfigured
    ? supabasePublic().rpc("search_classifieds_v3", { p_q: sp.q?.slice(0, 80) || null, p_category: cat, p_region: sp.region || null, p_kind: kind, p_limit: PER, p_offset: (page - 1) * PER, p_rental: rental })
    : Promise.resolve({ data: [] })]);
  const rows = ((res as { data: unknown }).data ?? []) as (Classified & { total_count: number })[];
  const total = rows[0]?.total_count ?? 0;
  const link = (extra: Partial<SP>) => {
    const u = new URLSearchParams(); const all = { q: sp.q, categorie: cat ?? undefined, region: sp.region, type: kind ?? (rental ? "location" : undefined), ...extra };
    for (const [k, v] of Object.entries(all)) if (v) u.set(k, String(v));
    return `/petites-annonces${u.size ? `?${u}` : ""}`;
  };
  return (
    <div className="container-page max-w-5xl py-6 md:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold md:text-3xl">Petites annonces</h1>
          <p className="mt-1 text-slate">Besoin d'un chauffeur, d'un service, d'un emploi ? Publiez votre demande ou proposez vos services.</p></div>
        <Link href="/petites-annonces/nouvelle" className="btn btn-primary press"><Icon name="plus" size={18} /> Publier une annonce</Link>
      </div>

      <form action="/petites-annonces" className="card mt-5 grid gap-3 p-4 sm:grid-cols-[1fr_180px_150px_auto]" role="search">
        <label className="sr-only" htmlFor="cl-q">Rechercher</label>
        <input id="cl-q" name="q" defaultValue={sp.q} maxLength={80} placeholder="Ex. chauffeur Thiès, ménage, cours de maths" className="field" />
        <label className="sr-only" htmlFor="cl-region">Région</label>
        <select id="cl-region" name="region" defaultValue={sp.region ?? ""} className="field"><option value="">Toutes les régions</option>{regions.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}</select>
        <label className="sr-only" htmlFor="cl-type">Type</label>
        <select id="cl-type" name="type" defaultValue={kind ?? (rental ? "location" : "")} className="field"><option value="">Tout</option><option value="demande">{CL_KINDS.demande}</option><option value="offre">{CL_KINDS.offre}</option><option value="location">Location</option></select>
        {cat && <input type="hidden" name="categorie" value={cat} />}
        <button type="submit" className="btn btn-secondary press"><Icon name="search" size={18} /> Rechercher</button>
      </form>

      <nav aria-label="Catégories" className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4">
        <Link href={link({ categorie: undefined, page: undefined })} aria-current={!cat ? "page" : undefined} className={`chip press shrink-0 ${!cat ? "border-orange-strong text-orange-text" : ""}`}>Tout</Link>
        {CL_CATEGORIES.map((c) => (
          <Link key={c.value} href={link({ categorie: c.value, page: undefined })} aria-current={cat === c.value ? "page" : undefined}
            className={`chip press shrink-0 gap-1.5 ${cat === c.value ? "border-orange-strong text-orange-text" : ""}`}><Icon name={c.icon} size={15} />{c.label}</Link>))}
      </nav>

      <p className="mt-5 text-sm text-slate">{total ? `${total} annonce${total > 1 ? "s" : ""}` : ""}</p>
      {rows.length ? (
        <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{rows.map((c) => <li key={c.id}><ClassifiedCard c={c} /></li>)}</ul>
      ) : (
        <div className="card mt-2 p-8 text-center">
          <p className="font-semibold">Aucune annonce pour cette recherche.</p>
          <p className="mt-1 text-sm text-slate">Soyez le premier : publiez ce que vous cherchez, les prestataires vous contacteront.</p>
          <Link href="/petites-annonces/nouvelle" className="btn btn-primary press mt-4">Publier une annonce</Link>
        </div>
      )}
      {total > page * PER && <div className="mt-5 text-center"><Link href={link({ page: String(page + 1) })} className="btn btn-secondary press">Annonces suivantes</Link></div>}
      <p className="mt-8 text-xs text-slate">Ne payez jamais d'avance une personne que vous n'avez pas rencontrée. Signalez toute annonce suspecte depuis sa page. <Link href="/aide/conditions" className="link">Règles de publication</Link></p>
    </div>
  );
}
