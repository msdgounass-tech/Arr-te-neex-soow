import { ActionForm } from "@/components/account/forms";
import { giftDaysAction } from "@/app/actions/admin-control";

/** Offrir des jours gratuits d'une formule à une boutique (sans paiement enregistré). */
export function GiftDays({ shopId }: { shopId: string }) {
  return (
    <details className="rounded-xl bg-orange-soft/60 p-3">
      <summary className="cursor-pointer text-sm font-semibold text-orange-text">Offrir des jours gratuits</summary>
      <ActionForm action={giftDaysAction} submitLabel="Offrir" className="mt-3 grid gap-3 sm:grid-cols-[1fr_7rem_1fr_auto] sm:items-end">
        <input type="hidden" name="shop" value={shopId} />
        <div><label className="label" htmlFor={`gp-${shopId}`}>Formule</label><select id={`gp-${shopId}`} name="plan" defaultValue="pro" className="field">
          <option value="starter">Starter</option><option value="pro">Pro</option><option value="business">Business</option></select></div>
        <div><label className="label" htmlFor={`gd-${shopId}`}>Jours</label><input id={`gd-${shopId}`} name="days" type="number" min={1} max={365} defaultValue={7} className="field" /></div>
        <div><label className="label" htmlFor={`gn-${shopId}`}>Raison (interne)</label><input id={`gn-${shopId}`} name="note" maxLength={200} className="field" placeholder="Partenaire, geste commercial…" /></div>
      </ActionForm>
    </details>
  );
}
