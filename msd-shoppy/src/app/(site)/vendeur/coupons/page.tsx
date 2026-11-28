import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle, Pill } from "@/components/ui/bits";
import { ActionForm } from "@/components/account/forms";
import { AdminButton as Btn } from "@/components/admin/AdminButton";
import { createCouponAction, toggleCouponAction } from "@/app/actions/seller";
import { Locked } from "@/components/ai/Locked";
import { formatDate, formatPrice } from "@/lib/format";

export const metadata = { title: "Coupons" };

export default async function CouponsPage() {
  await requireShop();
  const sb = await supabaseServer();
  const [{ data: lvl }, { data: list }, { data: matrix }] = await Promise.all([sb.rpc("feature_level", { p_feature: "coupons" }),
    sb.from("coupons").select("*").order("created_at", { ascending: false }), sb.from("plan_features").select("plan_code, feature, level")]);
  if (!lvl || lvl === "none") return <div><PageTitle title="Coupons de réduction" /><Locked feature="coupons" matrix={(matrix ?? []) as never} /></div>;
  return (
    <div className="space-y-6">
      <PageTitle title="Coupons de réduction" subtitle="Créez un code promo à partager (statut WhatsApp, affiche, Facebook). La remise est calculée et appliquée par Shoppy à la commande." />
      <section className="card p-5"><h2 className="mb-3 font-semibold">Nouveau coupon</h2>
        <ActionForm action={createCouponAction} submitLabel="Créer le coupon" className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="label">Code</span><input name="code" className="field uppercase" maxLength={20} placeholder="TABASKI10" required /></label>
          <div className="grid grid-cols-[1fr_auto] gap-2"><label className="block"><span className="label">Remise</span><input name="value" type="number" min={1} className="field" required /></label>
            <label className="block"><span className="label">Type</span><select name="kind" className="field"><option value="percent">%</option><option value="amount">F</option></select></label></div>
          <label className="block"><span className="label">Achat minimum (F)</span><input name="min_subtotal" type="number" min={0} className="field" placeholder="0" /></label>
          <label className="block"><span className="label">Valable jusqu'au (facultatif)</span><input name="ends_at" type="date" className="field" /></label>
          <label className="block"><span className="label">Nombre d'utilisations max (facultatif)</span><input name="max_uses" type="number" min={1} className="field" /></label>
        </ActionForm></section>
      <section className="card p-5"><h2 className="font-semibold">Mes coupons</h2>
        {(list ?? []).length ? <ul className="mt-3 divide-y divide-line">{(list ?? []).map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span><b className="font-mono">{c.code}</b> · {c.kind === "percent" ? `-${c.value} %` : `-${formatPrice(c.value)}`}{c.min_subtotal ? ` dès ${formatPrice(c.min_subtotal)}` : ""}
              <span className="block text-xs text-slate">{c.uses} utilisation(s){c.max_uses ? ` sur ${c.max_uses}` : ""}{c.ends_at ? ` · jusqu'au ${formatDate(c.ends_at)}` : ""}</span></span>
            <span className="flex items-center gap-2"><Pill tone={c.active ? "success" : "neutral"}>{c.active ? "Actif" : "Inactif"}</Pill>
              <Btn label={c.active ? "Désactiver" : "Réactiver"} action={toggleCouponAction.bind(null, c.id, !c.active)} /></span></li>))}</ul>
          : <p className="mt-2 text-sm text-slate">Aucun coupon pour le moment.</p>}</section>
    </div>
  );
}
