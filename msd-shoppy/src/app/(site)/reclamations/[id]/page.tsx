import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { ClaimSteps, DecideClaimForm, ReplyClaimForm } from "@/components/order/ClaimForms";
import { CLAIM_DECISIONS, CLAIM_REASONS, CLAIM_STATUS, TONE_CLASS } from "@/lib/claims";
import { formatDate, formatPrice } from "@/lib/format";

export const metadata: Metadata = { title: "Réclamation", robots: { index: false } };
const ROLE_LABEL: Record<string, string> = { acheteur: "Client", vendeur: "Vendeur", admin: "Shoppy by MSD", systeme: "Suivi" };

type Claim = { id: string; order_id: string; reason: string; status: string; decision: string | null; created_at: string; closed_at: string | null;
  order: { id: string; number: string; total: number; created_at: string; shop: { name: string; slug: string } | null } | null };

/** Fil d'une réclamation : même page pour le client, le vendeur et l'administration (accès vérifié en base). */
export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/reclamations/${id}`);
  const sb = await supabaseServer();
  const [{ data }, { data: role }, { data: messages }] = await Promise.all([
    sb.from("claims").select("id, order_id, reason, status, decision, created_at, closed_at, order:orders(id, number, total, created_at, shop:shops(name, slug))").eq("id", id).maybeSingle(),
    sb.rpc("claim_role", { p_claim: id }),
    sb.from("claim_messages").select("id, author_role, body, created_at").eq("claim_id", id).order("created_at")]);
  if (!data || !role) notFound();
  const c = data as unknown as Claim;
  const st = CLAIM_STATUS[c.status] ?? CLAIM_STATUS.ouverte;
  const open = !["resolue", "rejetee"].includes(c.status);
  const old = Date.now() - new Date(c.created_at).getTime() > 48 * 3600_000;
  const back = role === "acheteur" ? `/compte/commandes/${c.order_id}` : role === "vendeur" ? "/vendeur/reclamations" : "/admin/reclamations";
  return (
    <div className="container-page max-w-3xl py-6 md:py-10">
      <PageTitle title={`Réclamation — ${c.order?.number ?? ""}`} subtitle={`${CLAIM_REASONS[c.reason] ?? c.reason} · ouverte le ${formatDate(c.created_at, true)}`} back={back} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${TONE_CLASS[st.tone]}`}>{st.label}</span>
        {c.decision && <span className="rounded-full bg-mist px-3 py-1 text-sm">Décision : {CLAIM_DECISIONS[c.decision]}</span>}
        {c.order && <span className="text-sm text-slate">{c.order.shop?.name} · {formatPrice(c.order.total)}</span>}
        {role === "vendeur" && c.order && <Link href={`/vendeur/commandes/${c.order.id}`} className="link text-sm">Voir la commande</Link>}
      </div>
      <p className="mb-5 rounded-2xl bg-mist p-4 text-sm text-slate">Le paiement se fait directement auprès du vendeur : Shoppy by MSD accompagne la résolution (échanges, suivi, arbitrage)
        mais ne détient ni ne rembourse aucun paiement. Restez courtois et précis ; les échanges sont conservés.</p>
      <ol className="space-y-3">{(messages ?? []).map((m) => (
        <li key={m.id} className={`rounded-2xl p-4 text-sm ${m.author_role === "systeme" ? "bg-mist text-slate" : m.author_role === "admin" ? "border-2 border-orange-strong bg-orange-soft/40" : m.author_role === role ? "ml-6 bg-ink text-white" : "mr-6 border border-line bg-white"}`}>
          <p className={`mb-1 text-xs font-semibold ${m.author_role === role && m.author_role !== "systeme" && m.author_role !== "admin" ? "text-white/70" : "text-slate"}`}>{ROLE_LABEL[m.author_role] ?? m.author_role} · {formatDate(m.created_at, true)}</p>
          <p className="whitespace-pre-line break-words">{m.body}</p></li>))}</ol>
      {open && (
        <section className="card mt-5 space-y-4 p-5">
          <ReplyClaimForm claimId={c.id} />
          {role === "acheteur" && <ClaimSteps claimId={c.id} canClose canEscalate={c.status === "reponse_vendeur" || (c.status === "ouverte" && old)} />}
          {role === "acheteur" && c.status === "ouverte" && !old && <p className="text-xs text-slate">Sans réponse du vendeur sous 48 heures, vous pourrez demander l&apos;arbitrage de Shoppy by MSD.</p>}
        </section>)}
      {open && role === "admin" && <section className="card mt-5 p-5"><h2 className="mb-3 font-semibold">Décision de la plateforme</h2><DecideClaimForm claimId={c.id} /></section>}
    </div>
  );
}
