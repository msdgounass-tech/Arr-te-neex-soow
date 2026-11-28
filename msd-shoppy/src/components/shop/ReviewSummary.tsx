import { getShopReviews } from "@/lib/queries";
import { summarizeReviews } from "@/lib/reviews";
import { Stars } from "@/components/ui/bits";

/** Ce que disent les clients de la boutique (avis liés à des commandes terminées). */
export async function ReviewSummary({ shopId }: { shopId: string }) {
  const rs = await getShopReviews(shopId, 60);
  const s = summarizeReviews(rs);
  if (!s.n) return null;
  const max = Math.max(1, ...s.dist.map((d) => d.count));
  return (
    <section className="mt-6 rounded-2xl border border-line p-4" aria-labelledby="avis">
      <h2 id="avis" className="font-semibold">Ce que disent les clients de la boutique</h2>
      <div className="mt-3 flex items-center gap-4">
        <div className="text-center"><b className="block font-display text-3xl">{s.avg}</b><Stars value={s.avg ?? 0} /><span className="block text-xs text-slate">{s.n} avis vérifié(s)</span></div>
        <ul className="min-w-0 flex-1 space-y-1">{s.dist.map((d) => (
          <li key={d.star} className="flex items-center gap-2 text-xs"><span className="w-3">{d.star}</span>
            <span className="h-1.5 flex-1 rounded-full bg-mist"><span className="block h-1.5 rounded-full bg-orange-strong" style={{ width: `${(d.count / max) * 100}%` }} /></span>
            <span className="w-5 text-right text-slate">{d.count}</span></li>))}</ul>
      </div>
      {s.themes.length > 0 && <p className="mt-3 flex flex-wrap gap-2 text-xs">{s.themes.map((t) => (
        <span key={t.label} className={`rounded-full px-2.5 py-1 font-medium ${t.negative > t.positive ? "bg-danger-soft text-danger" : "bg-success-soft text-success"}`}>
          {t.label} · {t.count} avis</span>))}</p>}
      <p className="mt-2 text-xs text-slate">Résumé calculé sur les avis laissés après une commande terminée.</p>
    </section>
  );
}
