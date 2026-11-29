import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { ActionForm } from "@/components/account/forms";
import { saveAwayAction } from "@/app/actions/messages";

export const metadata = { title: "Mode absence" };

export default async function AwayPage() {
  const { shop } = await requireShop();
  const sb = await supabaseServer();
  const { data: a } = await sb.from("seller_away").select("*").eq("shop_id", shop.id).maybeSingle();
  const until = a?.until ? new Date(a.until).toISOString().slice(0, 10) : "";
  const box = "flex min-h-12 items-center gap-3 rounded-xl border border-line px-3 text-sm";
  return (
    <div className="max-w-xl space-y-5">
      <PageTitle title="Mode absence" subtitle="Confiez votre boutique à Shoppy AI quand vous n'êtes pas disponible." />
      {a?.enabled && <p className="rounded-xl bg-success-soft px-4 py-3 text-sm font-semibold text-success">Shoppy AI s&apos;occupe de votre boutique{until ? ` jusqu'au ${new Date(until).toLocaleDateString("fr-FR")}` : ""}.</p>}
      <ActionForm action={saveAwayAction} submitLabel="Enregistrer" className="card space-y-3 p-5">
        <input type="hidden" name="shop" value={shop.id} />
        <label className={`${box} font-semibold`}><input type="checkbox" name="enabled" defaultChecked={a?.enabled ?? false} className="h-5 w-5 accent-[var(--color-orange-strong)]" /> Je suis absent</label>
        <label className="block text-sm"><span className="label">Jusqu&apos;au (facultatif)</span><input type="date" name="until" defaultValue={until} className="field" /></label>
        <p className="pt-1 text-sm font-semibold">Pendant mon absence, Shoppy AI :</p>
        <label className={box}><input type="checkbox" name="auto_confirm" defaultChecked={a?.auto_confirm ?? true} className="h-5 w-5 accent-[var(--color-orange-strong)]" /> confirme les nouvelles commandes</label>
        <label className={box}><input type="checkbox" name="auto_reply" defaultChecked={a?.auto_reply ?? true} className="h-5 w-5 accent-[var(--color-orange-strong)]" /> répond aux messages des clients</label>
        <label className="block text-sm"><span className="label">Vos consignes pour Shoppy AI</span>
          <textarea name="instructions" rows={4} maxLength={1500} defaultValue={a?.instructions ?? ""} className="field"
            placeholder="Ex. : je reviens lundi. Livraison possible à Dakar dès mardi. Pas de remise sur les nouveautés." /></label>
        <p className="text-xs text-slate">Shoppy AI répond uniquement avec les informations de votre boutique et vos consignes. Il n&apos;invente ni prix ni délai, et ne demande jamais de paiement.</p>
      </ActionForm>
    </div>
  );
}
