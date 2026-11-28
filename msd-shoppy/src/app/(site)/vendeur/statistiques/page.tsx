import { Suspense } from "react";
import Link from "next/link";
import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { StatCard } from "@/components/seller/StatCard";
import { BarChart } from "@/components/seller/BarChart";
import { MarkStepDone } from "@/components/seller/MarkStepDone";
import { formatNumber, formatPrice } from "@/lib/format";
import { ShopNumbers } from "@/components/ai/ShopNumbers";
import type { SellerStats } from "@/lib/types";
import { SITE } from "@/lib/site";

export const metadata = { title: "Statistiques" };
const SRC_LABEL: Record<string, string> = { whatsapp: "WhatsApp", facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", autre: "Autres liens", direct: "Direct / recherche" };

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ jours?: string }> }) {
  const { jours } = await searchParams;
  const days = [7, 30, 90].includes(Number(jours)) ? Number(jours) : 30;
  const { shop } = await requireShop();
  const sb = await supabaseServer();
  const [{ data }, { data: src }, { data: camp }] = await Promise.all([sb.rpc("seller_stats", { p_days: days }), sb.rpc("traffic_sources", { p_days: days }),
    sb.rpc("campaign_performance", { p_days: days })]);
  const perf = camp as { sources: { source: string; visits: number; orders: number; completed: number; revenue: number }[];
    campaigns: { campaign: string; source: string; orders: number; completed: number; revenue: number }[] } | null;
  const sources = Object.entries((src ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]);
  const totalSrc = sources.reduce((n, [, v]) => n + v, 0);
  const s = data as SellerStats | null;
  const contacts = (s?.calls ?? 0) + (s?.whatsapp ?? 0);
  const conversion = s && s.product_views >= 20 ? Math.round((s.orders / s.product_views) * 1000) / 10 : null;
  return (
    <div className="space-y-6">
      <MarkStepDone stepKey="understand_stats" />
      <Suspense fallback={<div className="skeleton h-48 rounded-2xl" aria-label="Analyse en cours" />}><ShopNumbers /></Suspense>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold md:text-3xl">Statistiques</h1>
        <nav aria-label="Période" className="flex rounded-full bg-mist p-1">
          {[7, 30, 90].map((d) => <Link key={d} href={`/vendeur/statistiques?jours=${d}`} aria-current={d === days ? "page" : undefined}
            className={`press rounded-full px-4 py-1.5 text-sm font-semibold ${d === days ? "bg-white shadow-sm" : "text-slate"}`}>{d} jours</Link>)}
        </nav>
      </div>
      {!s ? <p className="text-slate">Statistiques indisponibles pour le moment.</p> : (<>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Visites de la boutique" value={formatNumber(s.shop_views)} icon="store" />
          <StatCard label="Consultations de produits" value={formatNumber(s.product_views)} icon="eye" />
          <StatCard label="Contacts (appel + WhatsApp)" value={formatNumber(contacts)} icon="phone" hint={`${s.whatsapp} WhatsApp · ${s.calls} appels`} />
          <StatCard label="Ajouts en favori" value={formatNumber(s.favorites)} icon="heart" />
          <StatCard label="Commandes reçues" value={formatNumber(s.orders)} icon="package" tone="orange"
            hint={s.orders_confirmed != null ? `${s.orders_confirmed} confirmées · ${s.orders_cancelled ?? 0} annulées ou refusées` : undefined} />
          <StatCard label="Ventes confirmées" value={formatNumber(s.completed_orders)} icon="check" tone="success" hint="Commandes terminées" />
          <StatCard label="Chiffre d'affaires" value={formatPrice(s.revenue_completed)} icon="wallet" hint="Commandes terminées uniquement" />
          <StatCard label="Partages" value={formatNumber(s.shares)} icon="share" hint={s.cart_adds != null ? `${s.cart_adds} ajouts au panier` : undefined} />
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <BarChart title="Consultations par jour" unit="consultations" data={s.series.map((d) => ({ day: d.day, value: d.views }))} />
          <BarChart title="Commandes reçues par jour" unit="commandes" data={s.series.map((d) => ({ day: d.day, value: d.orders }))} />
        </div>
        <section className="card p-5"><h2 className="font-semibold">D'où viennent vos visiteurs</h2>
          {totalSrc ? <ul className="mt-3 space-y-2 text-sm">{sources.map(([k, v]) => (
            <li key={k}><div className="flex justify-between"><span>{SRC_LABEL[k] ?? k}</span><span className="text-slate">{v} · {Math.round((v / totalSrc) * 100)} %</span></div>
              <div className="mt-1 h-2 rounded-full bg-mist"><div className="h-2 rounded-full bg-orange-strong" style={{ width: `${(v / totalSrc) * 100}%` }} /></div></li>))}</ul>
            : <p className="mt-2 text-sm text-slate">Pas encore de visite sur la période.</p>}
          <p className="mt-2 text-xs text-slate">Les liens partagés depuis Shoppy (boutons WhatsApp, Facebook, affiche, catalogue) indiquent leur origine. « Direct » regroupe les autres visites. Mesuré depuis le 28/11/2026.</p>
        </section>
        <section className="card overflow-x-auto p-5"><h2 className="font-semibold">Quelles campagnes vous rapportent des commandes</h2>
          <p className="mt-1 text-sm text-slate">Visites, commandes et ventes terminées selon l&apos;origine du lien. Les clics seuls ne suffisent pas : regardez les commandes.</p>
          {perf && perf.sources.some((r) => r.visits || r.orders) ? (
            <table className="mt-3 w-full min-w-[480px] text-left text-sm">
              <thead className="text-xs text-slate"><tr><th className="py-2">Origine</th><th>Visites</th><th>Commandes</th><th>Taux</th><th>Ventes terminées</th></tr></thead>
              <tbody className="divide-y divide-line">{perf.sources.filter((r) => r.visits || r.orders).map((r) => (
                <tr key={r.source}><td className="py-2 font-medium">{SRC_LABEL[r.source] ?? r.source}</td><td>{formatNumber(r.visits)}</td><td>{formatNumber(r.orders)}</td>
                  <td>{r.visits >= 10 ? `${Math.round((r.orders / r.visits) * 1000) / 10} %` : "—"}</td><td>{r.completed ? `${r.completed} · ${formatPrice(r.revenue)}` : "—"}</td></tr>))}</tbody></table>
          ) : <p className="mt-2 text-sm text-slate">Pas encore de donnée sur la période.</p>}
          {perf && perf.campaigns.length > 0 && <>
            <h3 className="mt-4 text-sm font-semibold">Vos campagnes nommées</h3>
            <ul className="mt-2 space-y-1 text-sm">{perf.campaigns.map((c) => <li key={c.campaign} className="flex flex-wrap justify-between gap-2"><span>« {c.campaign} » <span className="text-slate">({SRC_LABEL[c.source] ?? c.source})</span></span>
              <span className="text-slate">{c.orders} commande{c.orders > 1 ? "s" : ""}{c.completed ? ` · ${formatPrice(c.revenue)} encaissés` : ""}</span></li>)}</ul></>}
          <p className="mt-3 text-xs text-slate">Pour nommer une campagne, ajoutez <code className="rounded bg-mist px-1">?src=whatsapp&amp;campagne=tabaski</code> au lien de votre boutique :
            <span className="block break-all">{`${SITE.url}/b/${shop.slug}?src=whatsapp&campagne=tabaski`}</span> Mesuré depuis le 28/11/2026.</p>
        </section>
        <section className="card p-5"><h2 className="font-semibold">Produits les plus consultés</h2>
          {s.top_products.length ? (
            <ol className="mt-3 space-y-2">{s.top_products.map((p, i) => {
              const pct = (p.views / s.top_products[0].views) * 100;
              return (<li key={p.id} className="text-sm"><div className="flex justify-between gap-3"><Link href={`/vendeur/produits/${p.id}`} className="truncate hover:underline">{i + 1}. {p.title}</Link><b>{p.views}</b></div>
                <div className="mt-1 h-1.5 rounded-full bg-mist"><div className="h-full rounded-full bg-orange-strong" style={{ width: `${pct}%` }} /></div></li>);
            })}</ol>
          ) : <p className="mt-2 text-sm text-slate">Aucune consultation sur la période.</p>}
        </section>
        <section className="card space-y-2 p-5 text-sm">
          <h2 className="font-semibold">Comment lire ces chiffres</h2>
          {conversion != null && <p><b>{conversion} %</b> des consultations de produits ont mené à une commande sur la période.</p>}
          <p className="text-slate">Une visite ou une consultation est comptée une fois par visiteur et par demi-heure ; les répétitions et les clics automatiques sont ignorés. Vos propres visites ne sont jamais comptées. Les périodes couvrent des jours entiers, aujourd&apos;hui inclus.</p>
          <p className="text-slate">Les ventes confirmées correspondent aux commandes terminées sur Shoppy by MSD. Les commandes annulées ou refusées, et les ventes conclues uniquement sur WhatsApp, n'y figurent pas.</p>
          <Link href="/vendeur/assistant#understand_stats" className="link inline-block">Guide : comprendre ses statistiques</Link>
        </section>
      </>)}
    </div>
  );
}
