import { requireShopOwner } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle, Pill } from "@/components/ui/bits";
import { AdminButton as Btn } from "@/components/admin/AdminButton";
import { InviteForm } from "@/components/seller/GrowthTools";
import { LockedTool, toolGate, Usage } from "@/components/seller/ToolGate";
import { DataNote } from "@/components/ai/Locked";
import { removeStaffAction } from "@/app/actions/growth";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Employés" };
const TITLE = "Employés et rôles";
const SUB = "Donnez accès à votre boutique à vos vendeurs, sans partager votre mot de passe.";

export default async function StaffPage() {
  const mine = await requireShopOwner();
  const gate = await toolGate(mine, "staff");
  if (gate.level === "none" || !mine.canManage) return <LockedTool title={TITLE} subtitle={SUB} feature="staff" expired={!mine.canManage} />;
  const sb = await supabaseServer();
  const { data } = await sb.rpc("shop_staff_list");
  const staff = (data ?? []) as { user_id: string; full_name: string | null; email: string; status: "invited" | "active"; created_at: string }[];
  return (
    <div className="space-y-6">
      <PageTitle title={TITLE} subtitle={SUB} />
      <Usage used={staff.length} quota={gate.quota} label="Employés (invités et actifs)" />
      <section className="card p-5"><h2 className="mb-1 font-semibold">Inviter un employé</h2>
        <p className="mb-3 text-sm text-slate">La personne doit déjà avoir un compte client Shoppy by MSD. Elle accepte l'invitation depuis son compte.</p>
        <InviteForm /></section>
      <section className="card p-5"><h2 className="font-semibold">Équipe</h2>
        {staff.length ? <ul className="mt-3 divide-y divide-line">{staff.map((s) => (
          <li key={s.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span><b>{s.full_name || s.email}</b><span className="block text-xs text-slate">{s.email} · depuis le {formatDate(s.created_at)}</span></span>
            <span className="flex items-center gap-2"><Pill tone={s.status === "active" ? "success" : "warning"}>{s.status === "active" ? "Employé actif" : "Invitation envoyée"}</Pill>
              <Btn label={s.status === "active" ? "Retirer l'accès" : "Annuler"} tone="danger" confirmText="Retirer l'accès de cette personne à la boutique ?" action={removeStaffAction.bind(null, mine.shop.id, s.user_id)} /></span></li>))}</ul>
          : <p className="mt-2 text-sm text-slate">Aucun employé pour le moment.</p>}
      </section>
      <section className="card p-5"><h2 className="font-semibold">Rôles</h2>
        <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl bg-orange-soft p-4"><b className="text-orange-text">Propriétaire</b><p className="mt-1 text-slate">Tout, y compris l'abonnement, les paiements, la fiche boutique, la vérification d'identité, le parrainage et l'équipe.</p></div>
          <div className="rounded-xl bg-mist p-4"><b>Employé</b><p className="mt-1 text-slate">Produits, commandes, locations, livraison, messages, coupons, réclamations, statistiques, Shoppy AI, ventes flash et promotions.</p></div>
        </div></section>
      <DataNote>Les droits sont vérifiés par la base de données à chaque action. Si l'abonnement Business n'est plus actif, les employés perdent l'accès automatiquement, sans rien supprimer.</DataNote>
    </div>
  );
}
