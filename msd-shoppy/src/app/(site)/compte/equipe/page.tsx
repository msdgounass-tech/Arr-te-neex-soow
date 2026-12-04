import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle, Pill, EmptyState } from "@/components/ui/bits";
import { AdminButton as Btn } from "@/components/admin/AdminButton";
import { acceptInviteAction, removeStaffAction } from "@/app/actions/growth";

export const metadata = { title: "Invitations de boutique" };

export default async function MyInvitesPage() {
  const user = await requireUser("/compte/equipe");
  const sb = await supabaseServer();
  const { data } = await sb.rpc("my_staff_invites");
  const list = (data ?? []) as { shop_id: string; shop_name: string; shop_slug: string; status: "invited" | "active" }[];
  return (
    <div className="container-page max-w-2xl space-y-6 py-6 md:py-10">
      <PageTitle title="Invitations de boutique" subtitle="Les boutiques qui vous invitent à les aider à vendre sur Shoppy by MSD." back="/compte" />
      {list.length ? <ul className="card divide-y divide-line">{list.map((i) => (
        <li key={i.shop_id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <span><b>{i.shop_name}</b><span className="block text-xs text-slate">{i.status === "active" ? "Vous êtes employé de cette boutique." : "Invitation en attente de votre réponse."}</span></span>
          <span className="flex flex-wrap items-center gap-2">
            {i.status === "active" ? <><Pill tone="success">Employé</Pill><Link href="/vendeur" className="btn btn-sm btn-primary press">Ouvrir l'espace vendeur</Link>
              <Btn label="Quitter" tone="danger" confirmText="Quitter cette boutique ?" action={removeStaffAction.bind(null, i.shop_id, user.id)} /></>
              : <><Btn label="Accepter" tone="primary" action={acceptInviteAction.bind(null, i.shop_id)} />
                <Btn label="Refuser" confirmText="Refuser cette invitation ?" action={removeStaffAction.bind(null, i.shop_id, user.id)} /></>}
          </span></li>))}</ul>
        : <EmptyState icon="users" title="Aucune invitation" text="Quand une boutique vous invitera comme employé, l'invitation apparaîtra ici." />}
    </div>
  );
}
