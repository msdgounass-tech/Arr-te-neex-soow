import type { Metadata } from "next";
import Link from "next/link";
import { getMyShop, getProfile, requireUser } from "@/lib/auth";
import { AccountMenu } from "@/components/account/AccountNav";
import { cookies } from "next/headers";
import { Icon } from "@/components/ui/Icon";
import { LangSwitcher } from "@/components/layout/LangSwitcher";
import { AdminButton as Btn } from "@/components/admin/AdminButton";
import { acceptInviteAction, removeStaffAction } from "@/app/actions/growth";
import { supabaseServer } from "@/lib/supabase/server";
import { readLang } from "@/lib/i18n";

export const metadata: Metadata = { title: "Mon compte", robots: { index: false } };

export default async function AccountPage() {
  const user = await requireUser("/compte");
  const sb = await supabaseServer();
  const [profile, mine, jar, { data: inv }] = await Promise.all([getProfile(), getMyShop(), cookies(), sb.rpc("my_staff_invites")]);
  // Invitations de boutique en attente : affichées ici plutôt que dans une page à part.
  const all = (inv ?? []) as { shop_id: string; shop_name: string; status: "invited" | "active" }[];
  const invites = all.filter((i) => i.status === "invited");
  const staffOf = all.filter((i) => i.status === "active");
  return (
    <div className="container-page max-w-2xl py-6 md:py-10">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl font-bold md:text-3xl">Bonjour {profile?.full_name?.split(" ")[0] || ""}</h1>
          <p className="mt-1 truncate text-slate">{user.email}</p></div>
        <LangSwitcher lang={readLang(jar.get("lang")?.value)} />
      </div>
      {invites.map((i) => (
        <div key={i.shop_id} className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-orange-soft p-4 text-sm">
          <span className="flex items-center gap-2"><Icon name="users" size={18} className="text-orange-text" /><span><b>{i.shop_name}</b> vous invite à rejoindre son équipe.</span></span>
          <span className="flex gap-2"><Btn label="Accepter" tone="primary" action={acceptInviteAction.bind(null, i.shop_id)} />
            <Btn label="Refuser" confirmText="Refuser cette invitation ?" action={removeStaffAction.bind(null, i.shop_id, user.id)} /></span>
        </div>))}
      {staffOf.length > 0 && <Link href="/compte/equipe" className="press mt-4 flex items-center gap-2 rounded-2xl bg-mist p-4 text-sm"><Icon name="users" size={18} />
        <span className="flex-1">Employé de <b>{staffOf.map((i) => i.shop_name).join(", ")}</b></span><Icon name="chevron-right" size={16} /></Link>}
      <Link href={mine ? "/vendeur" : "/vendre"} className="press mt-6 flex items-center gap-4 rounded-3xl bg-ink p-5 text-white">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-orange"><Icon name="store" size={24} /></span>
        <span className="flex-1"><b className="block">{mine ? mine.shop.name : "Ouvrir ma boutique"}</b>
          <span className="text-sm text-white/80">{mine ? "Accéder à mon espace vendeur" : "7 jours d'essai gratuit, sans engagement"}</span></span>
        <Icon name="chevron-right" />
      </Link>
      {profile?.is_platform_admin && (
        <Link href="/admin" className="press mt-3 flex items-center gap-4 rounded-3xl border-2 border-orange-strong p-5">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-orange-soft text-orange-text"><Icon name="shield" size={24} /></span>
          <span className="flex-1"><b className="block">Administration de Shoppy by MSD</b><span className="text-sm text-slate">Toutes les boutiques, commandes, paiements et utilisateurs</span></span>
          <Icon name="chevron-right" />
        </Link>
      )}
      <div className="mt-6"><AccountMenu /></div>
    </div>
  );
}
