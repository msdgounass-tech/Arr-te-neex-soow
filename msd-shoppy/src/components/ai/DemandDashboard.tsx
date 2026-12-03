import Link from "next/link";
import { BarChart } from "@/components/seller/BarChart";
import { ConfidenceTag, DataNote } from "@/components/ai/Locked";
import { confidence, delta } from "@/lib/insights";
import { formatNumber } from "@/lib/format";

export type Demand = {
  days: number; domain?: number | null;
  totals: { searches: number; searches_no_result: number; product_views: number; product_views_prev?: number; favorites: number; cart_adds: number;
    orders_confirmed: number; orders_completed?: number };
  series: { day: string; views: number; cart_adds: number; orders: number; searches: number }[];
  categories: { id: number; name: string; domain_id: number; views: number; views_prev: number; favorites: number; cart_adds: number; orders: number; orders_completed?: number; supply: number; demand_per_offer: number | null }[];
  top_searches: { term: string; count: number; avg_results: number }[];
  unmet_searches: { term: string; count: number; avg_results: number }[];
  top_products: { title: string; shop: string; views: number; cart_adds: number; favorites: number }[] | null;
};

const enc = encodeURIComponent;
/** Liens vers des sources publiques officielles, préremplis : Shoppy n'en extrait aucune donnée, le vendeur consulte lui-même. */
export function ExternalResearch({ terms }: { terms: string[] }) {
  if (!terms.length) return null;
  return (
    <section className="card p-5"><h3 className="font-semibold">Vérifier sur les sources externes</h3>
      <p className="mt-1 text-sm text-slate">Ces outils publics ne sont pas connectés à Shoppy : ils s'ouvrent avec la recherche déjà remplie, pour le Sénégal. Aucun chiffre n'en est importé ni inventé.</p>
      <ul className="mt-3 space-y-3">{terms.slice(0, 5).map((t) => (
        <li key={t} className="flex flex-wrap items-center gap-2 text-sm"><b className="mr-1">« {t} »</b>
          <a className="chip press" target="_blank" rel="noopener noreferrer" href={`https://trends.google.com/trends/explore?geo=SN&q=${enc(t)}`}>Google Trends</a>
          <a className="chip press" target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=SN&q=${enc(t)}&search_type=keyword_unordered`}>Publicités Meta</a>
          <a className="chip press" target="_blank" rel="noopener noreferrer" href="https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/fr">TikTok Creative Center</a>
        </li>))}</ul>
      <p className="mt-3 text-xs text-slate">Pour apparaître dans Google Shopping, un vendeur peut aussi créer un compte <a className="link" target="_blank" rel="noopener noreferrer" href="https://merchants.google.com/">Google Merchant Center</a>.</p>
    </section>
  );
}

function Bars({ rows }: { rows: { label: string; value: number; hint: string; href?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2">{rows.map((r) => (
      <li key={r.label} className="text-sm"><div className="flex justify-between gap-3">{r.href?.startsWith("http") ? <a href={r.href} target="_blank" rel="noopener noreferrer" className="link min-w-0 truncate font-medium">{r.label} (voir en images)</a> : r.href ? <Link href={r.href} className="link min-w-0 truncate font-medium">{r.label}</Link> : <span className="min-w-0 truncate font-medium">{r.label}</span>}<span className="shrink-0 text-slate">{r.hint}</span></div>
        <div className="mt-1 h-2 rounded-full bg-mist"><div className="h-2 rounded-full bg-orange-strong" style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} /></div></li>))}</ul>
  );
}

function viewsTrend(now: number, prev?: number) {
  if (prev == null) return "";
  const v = delta(now, prev);
  return v == null ? "pas de période précédente" : `${v > 0 ? "+" : ""}${v} % vs période précédente`;
}

export function DemandDashboard({ d, limited = false }: { d: Demand; limited?: boolean }) {
  const t = d.totals;
  const cats = limited ? d.categories.slice(0, 3) : d.categories;
  const opportunities = d.categories.filter((c) => (c.demand_per_offer ?? 0) >= 5 || (c.supply === 0 && c.views > 0)).slice(0, 5);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2"><ConfidenceTag value={confidence(t.product_views, t.orders_confirmed)} />
        <span className="text-xs text-slate">{d.days} derniers jours, aujourd&apos;hui inclus · {d.domain ? "secteur sélectionné" : "toute la marketplace"} · données agrégées et anonymes</span></div>
      <DataNote>Une consultation, un favori, un ajout au panier ou une recherche montrent un intérêt : ce ne sont pas des achats. Une commande confirmée est acceptée par le vendeur ; une commande terminée est livrée et clôturée. Chaque visiteur n'est compté qu'une fois par produit et par demi-heure. Aucun historique individuel n'est montré.</DataNote>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {[["Recherches", t.searches, `${t.searches_no_result} sans résultat${d.domain ? " · tous secteurs" : ""}`],
          ["Consultations de produits", t.product_views, viewsTrend(t.product_views, t.product_views_prev)], ["Favoris", t.favorites, ""],
          ["Ajouts au panier", t.cart_adds, "mesurés depuis le 28/11/2026"], ["Commandes confirmées", t.orders_confirmed, "acceptées par le vendeur"],
          ["Commandes terminées", t.orders_completed ?? 0, "livrées et clôturées"]].map(([l, v, h]) => (
          <div key={l as string} className="card p-4"><span className="text-sm text-slate">{l}</span><b className="block font-display text-2xl">{formatNumber(v as number)}</b>{h && <span className="text-xs text-slate">{h}</span>}</div>))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BarChart title="Consultations par jour" unit="consultations" data={d.series.map((s) => ({ day: s.day, value: s.views }))} />
        <BarChart title="Commandes confirmées par jour" unit="commandes" data={d.series.map((s) => ({ day: s.day, value: s.orders }))} />
      </div>
      {opportunities.length > 0 && !limited && (
        <section className="card p-5"><h3 className="font-semibold">Opportunités : forte demande, peu d'offres</h3>
          <ul className="mt-3 space-y-2 text-sm">{opportunities.map((c) => (
            <li key={c.id} className="rounded-xl border border-line p-3"><Link href={`/explorer?categorie=${c.id}&tri=popular`} className="link font-semibold">{c.name}</Link> — {c.views} consultations et {c.cart_adds} ajouts au panier pour {c.supply} produit(s) disponible(s).</li>))}</ul></section>
      )}
      <section className="card p-5"><h3 className="font-semibold">Catégories les plus demandées</h3>
        <p className="mt-1 text-xs text-slate">Classement : consultations + ajouts au panier + commandes, rapportés au nombre de produits disponibles.</p>
        <div className="mt-3">{cats.length ? <Bars rows={cats.map((c) => { const g = delta(c.views, c.views_prev); return { label: c.name, href: `/explorer?categorie=${c.id}&tri=popular`, value: c.views + 3 * c.cart_adds + 5 * c.orders,
          hint: `${c.views} consult. · ${c.cart_adds} paniers · ${c.orders} cmd · ${c.supply} offre(s)${g == null ? "" : ` · ${g >= 0 ? "+" : ""}${g} %`}` }; })} />
          : <p className="text-sm text-slate">Pas encore assez d'activité pour dégager une tendance.</p>}</div>
        {limited && <p className="mt-3 text-xs text-slate">Aperçu limité aux 3 premières catégories (Starter). Analyse complète avec la formule Pro.</p>}
      </section>
      {!limited && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="card min-w-0 p-5"><h3 className="font-semibold">Recherches fréquentes</h3>
            {d.top_searches.length ? <Bars rows={d.top_searches.slice(0, 10).map((s) => ({ label: s.term, href: `/explorer?q=${encodeURIComponent(s.term)}`, value: s.count, hint: `${s.count} fois · ${s.avg_results} résultat(s)` }))} />
              : <p className="mt-2 text-sm text-slate">Aucune recherche répétée sur la période.</p>}</section>
          <section className="card min-w-0 p-5"><h3 className="font-semibold">Besoins mal satisfaits</h3>
            <p className="mt-1 text-xs text-slate">Cherchés au moins 2 fois, moins de 3 résultats en moyenne.</p>
            {d.unmet_searches.length ? <Bars rows={d.unmet_searches.slice(0, 10).map((s) => ({ label: s.term, href: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(s.term)}`, value: s.count, hint: `${s.count} fois · ${s.avg_results} résultat(s)` }))} />
              : <p className="mt-2 text-sm text-slate">Aucun besoin non satisfait détecté pour l'instant.</p>}</section>
        </div>
      )}
      {d.top_products && (
        <section className="card overflow-x-auto p-5"><h3 className="font-semibold">Produits les plus consultés (administration)</h3>
          <table className="mt-3 w-full min-w-[480px] text-left text-sm"><thead className="text-xs text-slate"><tr><th className="py-2">Produit</th><th>Boutique</th><th>Consult.</th><th>Paniers</th><th>Favoris</th></tr></thead>
            <tbody className="divide-y divide-line">{d.top_products.map((p) => <tr key={p.title + p.shop}><td className="max-w-[200px] truncate py-2">{p.title}</td><td>{p.shop}</td><td>{p.views}</td><td>{p.cart_adds}</td><td>{p.favorites}</td></tr>)}</tbody></table></section>
      )}
      <ExternalResearch terms={[...d.unmet_searches.map((s) => s.term), ...d.categories.slice(0, 3).map((c) => c.name)]} />
    </div>
  );
}
