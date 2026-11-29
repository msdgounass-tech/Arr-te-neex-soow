"use client";
import { useEffect, useState, useTransition } from "react";
import { setOrderStatusAction } from "@/app/actions/orders";
import { toast } from "@/components/ui/toast";
import { Sheet } from "@/components/ui/Sheet";
import type { OrderStatus } from "@/lib/types";

// Étapes que le vendeur peut cocher directement (mêmes règles qu'en base : set_order_status).
const CHOICES: Partial<Record<OrderStatus, { to: OrderStatus; label: string; done: string }[]>> = {
  pending: [{ to: "confirmed", label: "Confirmée", done: "Commande confirmée" }],
  confirmed: [{ to: "preparing", label: "En préparation", done: "Commande en préparation" }, { to: "shipped", label: "Expédiée", done: "Commande expédiée" }, { to: "delivered", label: "Livrée", done: "Commande livrée" }],
  preparing: [{ to: "shipped", label: "Expédiée", done: "Commande expédiée" }, { to: "delivered", label: "Livrée", done: "Commande livrée" }],
  shipped: [{ to: "delivered", label: "Livrée", done: "Commande livrée" }],
  delivered: [{ to: "completed", label: "Terminée", done: "Commande terminée" }],
};

export function SellerOrderActions({ orderId, status }: { orderId: string; status: OrderStatus }) {
  const [pending, start] = useTransition();
  const [refuse, setRefuse] = useState<null | "refused" | "cancelled">(null);
  const [reason, setReason] = useState("");
  const choices = CHOICES[status] ?? [];
  const [pick, setPick] = useState<OrderStatus | null>(choices[0]?.to ?? null);
  useEffect(() => { setPick(CHOICES[status]?.[0]?.to ?? null); }, [status]);
  const run = (to: OrderStatus, msg: string, note?: string) => start(async () => {
    const r = await setOrderStatusAction(orderId, to, note);
    toast(r.ok ? msg : r.error, r.ok ? "success" : "error");
    if (r.ok) setRefuse(null);
  });
  return (
    <div className="space-y-2">
      {choices.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold">Où en est la commande ?</legend>
          {choices.map((c) => (
            <label key={c.to} className={`press flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 ${pick === c.to ? "border-orange-strong bg-orange-soft/50" : "border-line"}`}>
              <input type="radio" name="next-status" className="h-5 w-5 accent-[var(--color-orange-strong)]" checked={pick === c.to} onChange={() => setPick(c.to)} />
              <span className="font-medium">{c.label}</span></label>))}
          <button type="button" disabled={pending || !pick} className="btn btn-primary press w-full"
            onClick={() => { const c = choices.find((x) => x.to === pick); if (c) run(c.to, c.done); }}>{pending ? "Patientez…" : "Valider"}</button>
        </fieldset>
      )}
      {status === "delivered" && <p className="text-xs text-slate">Le client peut aussi confirmer la réception lui-même. Une commande terminée compte dans vos ventes et ouvre la possibilité d'un avis.</p>}
      {status === "pending" && <button type="button" disabled={pending} className="btn btn-secondary press w-full" onClick={() => setRefuse("refused")}>Refuser</button>}
      {(status === "confirmed" || status === "preparing") && <button type="button" disabled={pending} className="btn btn-ghost press w-full text-danger" onClick={() => setRefuse("cancelled")}>Annuler la commande</button>}
      <Sheet open={refuse !== null} onClose={() => setRefuse(null)} title={refuse === "refused" ? "Refuser la commande" : "Annuler la commande"}
        footer={<button type="button" disabled={pending || reason.trim().length < 3} className="btn btn-danger press w-full" onClick={() => run(refuse!, refuse === "refused" ? "Commande refusée" : "Commande annulée", reason)}>Confirmer</button>}>
        <label className="label" htmlFor="reason">Motif communiqué au client</label>
        <textarea id="reason" data-autofocus rows={3} className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. Produit en rupture, nous vous proposons…" />
        <p className="hint">Le stock réservé par la commande est automatiquement remis en vente.</p>
      </Sheet>
    </div>
  );
}
