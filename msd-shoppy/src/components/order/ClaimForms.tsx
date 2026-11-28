"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/account/forms";
import { claimStepAction, decideClaimAction, openClaimAction, replyClaimAction } from "@/app/actions/claims";
import { CLAIM_DECISIONS, CLAIM_REASONS } from "@/lib/claims";
import { toast } from "@/components/ui/toast";

/** Ouverture d'une réclamation depuis la page de commande (client connecté). */
export function OpenClaimForm({ orderId }: { orderId: string }) {
  return (
    <ActionForm action={openClaimAction} submitLabel="Envoyer au vendeur" className="space-y-3">
      <input type="hidden" name="order" value={orderId} />
      <div><label className="label" htmlFor="reason">Quel est le problème ?</label>
        <select id="reason" name="reason" className="field" defaultValue="non_conforme">{Object.entries(CLAIM_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div><label className="label" htmlFor="body">Expliquez la situation</label>
        <textarea id="body" name="body" className="field min-h-24" maxLength={2000} required placeholder="Ex. : la robe reçue est rouge alors que j'ai commandé la bleue. Je souhaite un échange." /></div>
      <p className="text-xs text-slate">Le vendeur est prévenu et invité à répondre sous 48 heures. Sans accord, vous pourrez demander l&apos;arbitrage de Shoppy by MSD.</p>
    </ActionForm>
  );
}

export function ReplyClaimForm({ claimId }: { claimId: string }) {
  const router = useRouter();
  return (
    <ActionForm action={replyClaimAction} submitLabel="Envoyer" className="space-y-3" onDone={() => router.refresh()}>
      <input type="hidden" name="claim" value={claimId} />
      <label className="label" htmlFor="reply">Votre message</label>
      <textarea id="reply" name="body" className="field min-h-20" maxLength={2000} required />
    </ActionForm>
  );
}

export function ClaimSteps({ claimId, canEscalate, canClose }: { claimId: string; canEscalate: boolean; canClose: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (step: "escalate" | "close") => start(async () => {
    const r = await claimStepAction(claimId, step);
    toast(r.ok ? r.message ?? "C'est fait." : r.error, r.ok ? "success" : "error");
    if (r.ok) router.refresh();
  });
  if (!canEscalate && !canClose) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {canClose && <button type="button" className="btn btn-secondary press" disabled={pending} onClick={() => run("close")}>Le problème est réglé</button>}
      {canEscalate && <button type="button" className="btn btn-primary press" disabled={pending}
        onClick={() => { if (window.confirm("Demander à Shoppy by MSD d'arbitrer cette réclamation ?")) run("escalate"); }}>Demander l&apos;arbitrage de Shoppy</button>}
    </div>
  );
}

export function DecideClaimForm({ claimId }: { claimId: string }) {
  const router = useRouter();
  return (
    <ActionForm action={decideClaimAction} submitLabel="Rendre la décision" className="space-y-3" onDone={() => router.refresh()}>
      <input type="hidden" name="claim" value={claimId} />
      <div><label className="label" htmlFor="decision">Décision</label>
        <select id="decision" name="decision" className="field">{Object.entries(CLAIM_DECISIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div><label className="label" htmlFor="note">Motif (communiqué aux deux parties)</label>
        <textarea id="note" name="note" className="field min-h-20" maxLength={1500} required /></div>
    </ActionForm>
  );
}
