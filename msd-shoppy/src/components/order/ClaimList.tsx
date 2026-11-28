import Link from "next/link";
import { CLAIM_REASONS, CLAIM_STATUS, TONE_CLASS } from "@/lib/claims";
import { formatDate } from "@/lib/format";

export type ClaimRow = { id: string; reason: string; status: string; created_at: string; updated_at: string; order: { number: string } | null; shop?: { name: string } | null };

/** Liste de réclamations (vendeur ou administration) : les plus urgentes d'abord. */
export function ClaimList({ rows, showShop = false }: { rows: ClaimRow[]; showShop?: boolean }) {
  const rank: Record<string, number> = { escaladee: 0, ouverte: 1, reponse_vendeur: 2, resolue: 3, rejetee: 4 };
  const sorted = [...rows].sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || b.updated_at.localeCompare(a.updated_at));
  if (!sorted.length) return <p className="card p-5 text-sm text-slate">Aucune réclamation pour le moment. Les clients peuvent signaler un problème depuis le suivi de leur commande.</p>;
  return (
    <ul className="space-y-2">{sorted.map((r) => { const st = CLAIM_STATUS[r.status] ?? CLAIM_STATUS.ouverte; return (
      <li key={r.id}><Link href={`/reclamations/${r.id}`} className="card card-interactive press flex flex-wrap items-center justify-between gap-2 p-4">
        <span className="min-w-0"><b className="block">{r.order?.number ?? "Commande"}{showShop && r.shop ? ` · ${r.shop.name}` : ""}</b>
          <span className="text-sm text-slate">{CLAIM_REASONS[r.reason] ?? r.reason} · {formatDate(r.created_at)}</span></span>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${TONE_CLASS[st.tone]}`}>{st.label}</span></Link></li>); })}</ul>
  );
}
