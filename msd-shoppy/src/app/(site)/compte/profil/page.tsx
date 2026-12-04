import type { Metadata } from "next";
import { getProfile, requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { getRegions } from "@/lib/queries";
import { ActionForm } from "@/components/account/forms";
import { PageTitle } from "@/components/ui/bits";
import { AddressManager } from "@/components/account/AddressManager";
import { updateProfileAction } from "@/app/actions/account";
import type { Address } from "@/lib/types";

export const metadata: Metadata = { title: "Profil et adresses", robots: { index: false } };

export default async function ProfilePage() {
  const user = await requireUser("/compte/profil");
  const sb = await supabaseServer();
  const [profile, { data: addresses }, regions] = await Promise.all([getProfile(),
    sb.from("addresses").select("*").order("is_default", { ascending: false }).order("created_at"), getRegions()]);
  return (
    <div className="container-page max-w-xl space-y-6 py-6 md:py-10">
      <PageTitle title="Profil et adresses" back="/compte" />
      <section>
        <h2 className="mb-3 font-semibold">Informations personnelles</h2>
        <ActionForm action={updateProfileAction} submitLabel="Enregistrer" className="card space-y-4 p-5">
          <div><label className="label" htmlFor="full_name">Nom complet</label><input id="full_name" name="full_name" className="field" defaultValue={profile?.full_name ?? ""} autoComplete="name" /></div>
          <div><label className="label" htmlFor="phone">Téléphone</label><input id="phone" name="phone" type="tel" className="field" defaultValue={profile?.phone ?? ""} placeholder="77 123 45 67" autoComplete="tel" />
            <p className="hint">Privé : utilisé pour vos commandes, jamais affiché publiquement.</p></div>
          <div><span className="label">Adresse e-mail</span><p className="text-sm">{user.email}</p><p className="hint">Modifiable dans Paramètres et sécurité.</p></div>
        </ActionForm>
      </section>
      <section id="adresses" className="scroll-mt-24">
        <h2 className="mb-3 font-semibold">Adresses de livraison</h2>
        <AddressManager addresses={(addresses ?? []) as Address[]} regions={regions} />
      </section>
    </div>
  );
}
