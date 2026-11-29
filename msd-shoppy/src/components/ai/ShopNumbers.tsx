import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { aiConfigured } from "@/lib/ai/provider";
import { delta, salesFindings, stockAlerts, conversion } from "@/lib/insights";
import { getSalesInsights } from "@/lib/ai/data";
import { formatNumber, formatPrice } from "@/lib/format";
import { Icon } from "@/components/ui/Icon";
import { ConfidenceTag } from "@/components/ai/Locked";
import { AdvisorInline } from "@/components/ai/AdvisorInline";
import { CountUp } from "@/components/motion/CountUp";

const QUESTION = "Analyse les chiffres de ma boutique sur les 30 derniers jours : ce qui marche, ce qui ne marche pas, pourquoi, et les 3 actions les plus utiles cette semaine.";

function Trend({ cur, prev }: { cur: number; prev: number }) {
  const d = delta(cur, prev);
  if (d == null) return <span className="text-xs text-slate">nouvelle période</span>;
  return <span className={`inline-flex items-center gap-1 text-xs font-semibold ${d >= 0 ? "text-success" : "text-danger"}`}><Icon name={d >= 0 ? "trend-up" : "trend-down"} size={14} />{d >= 0 ? "+" : ""}{d} %</span>;
}

/** Bloc « Shoppy AI analyse vos chiffres » : constats calculés sur les vraies données + analyse rédigée à la demande. */
export async function ShopNumbers() {
  const sb = await supabaseServer();
  const [s, { data: lvl }] = await Promise.all([getSalesInsights(30), sb.rpc("feature_level", { p_feature: "ai_chat" })]);
  if (!s) return null;
  const t = s.totals;
  const notes = [...salesFindings(s), ...stockAlerts(s).filter((a) => a.level !== "dormant").map((a) => ({ kind: a.level, productId: a.productId, title: a.title, text: a.text, tone: "danger" as const, confidence: "moyenne" as const }))].slice(0, 3);
  const conv = conversion(t.views, t.orders);
  const canAsk = lvl && lvl !== "none" && aiConfigured();
  return (
    <section className="card space-y-4 p-5" aria-labelledby="ai-numbers">
      <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-ink text-white"><Icon name="sparkles" size={20} /></span>
        <div><h2 id="ai-numbers" className="font-semibold">Shoppy AI analyse vos chiffres</h2><p className="text-xs text-slate">30 derniers jours, comparés aux 30 précédents · données réelles</p></div></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div><span className="text-xs text-slate">Consultations</span><b className="block font-display text-xl"><CountUp value={t.views} /></b><Trend cur={t.views} prev={t.views_prev} /></div>
        <div><span className="text-xs text-slate">Commandes</span><b className="block font-display text-xl"><CountUp value={t.orders} /></b><Trend cur={t.orders} prev={t.orders_prev} /></div>
        <div><span className="text-xs text-slate">Conversion</span><b className="block font-display text-xl">{conv == null ? "—" : `${conv} %`}</b><ConfidenceTag value={t.views >= 200 ? "bonne" : t.views >= 30 ? "moyenne" : "faible"} /></div>
        <div><span className="text-xs text-slate">Chiffre d'affaires</span><b className="block font-display text-xl"><CountUp value={t.revenue} kind="money" /></b><Trend cur={t.revenue} prev={t.revenue_prev} /></div>
      </div>
      {notes.length > 0 ? (
        <ul className="space-y-2">{notes.map((n) => (
          <li key={n.kind + n.productId} className="flex gap-3 rounded-xl border border-line p-3 text-sm">
            <Icon name={n.tone === "success" ? "chart" : "info"} size={18} className={`mt-0.5 shrink-0 ${n.tone === "success" ? "text-success" : n.tone === "danger" ? "text-danger" : "text-warning"}`} />
            <span><b>{n.title}</b> — {n.text}</span></li>))}</ul>
      ) : <p className="text-sm text-slate">Rien d'anormal détecté sur la période. Continuez à publier et à partager vos produits.</p>}
      {canAsk ? <AdvisorInline question={QUESTION} label="Analyse détaillée par Shoppy AI" />
        : <p className="text-sm text-slate">L'analyse rédigée par Shoppy AI est incluse à partir de la formule Pro. <Link href="/vendeur/ia/ventes" className="link">Voir l'analyse des ventes</Link></p>}
    </section>
  );
}
