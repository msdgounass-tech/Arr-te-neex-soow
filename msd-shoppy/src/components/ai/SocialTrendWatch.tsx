import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { Demand } from "@/components/ai/DemandDashboard";

const enc = encodeURIComponent;
type Row = { term: string; why: string; hot?: boolean };

/** Mots à surveiller, recalculés à chaque visite à partir des données réelles de Shoppy (recherches, recherches sans offre, produits consultés). */
export function trendTerms(d: Demand | null, max = 12): Row[] {
  if (!d) return [];
  const seen = new Set<string>(); const out: Row[] = [];
  const add = (term: string, why: string, hot = false) => {
    const t = term.trim().replace(/\s+/g, " ").slice(0, 60); const k = t.toLowerCase();
    if (t.length < 2 || seen.has(k) || out.length >= max) return; seen.add(k); out.push({ term: t, why, hot });
  };
  for (const u of (d.unmet_searches ?? []).slice(0, 4)) add(u.term, `Cherché ${u.count} fois sur Shoppy, peu d'offres`, true);
  for (const s of (d.top_searches ?? []).slice(0, 6)) add(s.term, `Cherché ${s.count} fois sur Shoppy`);
  for (const p of (d.top_products ?? []).slice(0, 4)) add(p.title.split(" ").slice(0, 3).join(" "), `Produit très consulté (${p.views} vues)`);
  const cats = [...(d.categories ?? [])].sort((a, b) => (b.orders - a.orders) || (b.views - a.views));
  for (const c of cats.slice(0, 6)) add(c.name, c.orders ? `Catégorie qui vend sur Shoppy (${c.orders} commande${c.orders > 1 ? "s" : ""})` : c.views ? `Catégorie consultée sur Shoppy (${c.views} vues)` : "Catégorie de votre secteur");
  return out;
}

/**
 * Veille des publicités Facebook, Instagram et TikTok. Meta ne fournit les données des publicités commerciales que pour l'Europe :
 * Shoppy n'importe ni n'invente aucun classement. Les mots changent automatiquement avec la demande réelle ; chaque lien ouvre
 * les publicités actives EN CE MOMENT au Sénégal, avec la recherche déjà remplie.
 */
export function SocialTrendWatch({ d, days, compact = false }: { d: Demand | null; days: number; compact?: boolean }) {
  const rows = trendTerms(d, compact ? 6 : 12);
  return (
    <section className="card p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#1877f2] text-white"><Icon name="facebook" size={20} /></span>
        <div><h3 className="font-semibold">Produits gagnants sur Facebook, Instagram et TikTok</h3>
          <p className="mt-1 text-xs text-slate">Liste mise à jour automatiquement selon ce que les clients cherchent vraiment sur Shoppy ({days} derniers jours).
            Chaque bouton ouvre les publicités <b>actives en ce moment au Sénégal</b> pour ce produit.</p></div>
      </div>
      {!rows.length ? <p className="mt-4 text-sm text-slate">Pas encore assez de recherches pour proposer des produits à surveiller. La liste se remplira seule avec l'activité des clients.</p> : (
        <ul className="mt-4 divide-y divide-line">{rows.map((r) => (
          <li key={r.term} className="py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <b className="text-sm">{r.term}</b>
              <span className={`text-xs ${r.hot ? "font-semibold text-orange-text" : "text-slate"}`}>{r.why}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <a className="chip press" target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=SN&media_type=all&q=${enc(r.term)}&search_type=keyword_unordered`}><Icon name="facebook" size={14} />Pubs Facebook et Instagram</a>
              <a className="chip press" target="_blank" rel="noopener noreferrer" href={`https://www.tiktok.com/search?q=${enc(r.term + " Sénégal")}`}><Icon name="tiktok" size={14} />TikTok</a>
              <Link className="chip press" href={`/explorer?q=${enc(r.term)}`}><Icon name="search" size={14} />Sur Shoppy</Link>
              <Link className="chip press" href={`/vendeur/produits/nouveau?titre=${enc(r.term)}`}><Icon name="plus" size={14} />Ajouter ce produit</Link>
            </div>
          </li>))}</ul>
      )}
      {!compact && <div className="mt-3 space-y-1 rounded-xl bg-mist p-3 text-xs text-slate">
        <p><b>Repérer un produit gagnant :</b> une publicité <b>active depuis plusieurs semaines</b>, déclinée en plusieurs versions ou reprise par plusieurs pages, est souvent rentable (les annonceurs arrêtent vite celles qui ne vendent pas).</p>
        <p>Pour les tendances TikTok par pays : <a className="link" target="_blank" rel="noopener noreferrer" href="https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/fr">TikTok Creative Center</a>.</p>
        <p>Meta ne publie les chiffres (budget, portée) des publicités commerciales que pour l'Europe : Shoppy n'affiche donc aucun chiffre Facebook et n'invente aucun classement.</p>
      </div>}
    </section>
  );
}
