import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getProfile, requireUser } from "@/lib/auth";
import { PageTitle } from "@/components/ui/bits";
import { PromoToggle } from "@/components/account/PromoToggle";
import { PushToggle } from "@/components/account/PushToggle";
import { SoundToggle } from "@/components/layout/SoundToggle";
import { LangSwitcher } from "@/components/layout/LangSwitcher";
import { ChangeEmail, ChangePassword, SignOutEverywhere } from "@/components/account/SecurityForms";
import { TwoFactor } from "@/components/account/TwoFactor";
import { ActionForm } from "@/components/account/forms";
import { deleteAccountAction } from "@/app/actions/account";
import { readLang } from "@/lib/i18n";

export const metadata: Metadata = { title: "Paramètres et sécurité", robots: { index: false } };

export default async function SettingsPage() {
  const user = await requireUser("/compte/parametres");
  const [profile, jar] = await Promise.all([getProfile(), cookies()]);
  return (
    <div className="container-page max-w-xl space-y-4 py-6 md:py-10">
      <PageTitle title="Paramètres et sécurité" back="/compte" />
      <section className="card divide-y divide-line">
        <div className="flex items-center justify-between gap-3 p-5"><div><h2 className="font-semibold">Langue</h2><p className="text-sm text-slate">Langue d'affichage du site.</p></div><LangSwitcher lang={readLang(jar.get("lang")?.value)} /></div>
        <div className="space-y-3 p-5"><h2 className="font-semibold">Notifications</h2><PushToggle /><PromoToggle initial={profile?.notify_promotions ?? true} /></div>
        <div className="p-5"><h2 className="font-semibold">Ambiance sonore</h2><p className="mb-2 mt-1 text-sm text-slate">Musique d'ambiance légère, toujours désactivée au démarrage.</p><SoundToggle className="-ml-3" /></div>
      </section>

      <h2 id="securite" className="scroll-mt-24 pt-2 font-display text-lg font-bold">Sécurité du compte</h2>
      <section className="card divide-y divide-line">
        <div className="p-5"><h3 className="mb-3 font-semibold">Mot de passe</h3><ChangePassword /></div>
        <div className="p-5"><h3 className="mb-3 font-semibold">Double authentification</h3><TwoFactor /></div>
        <div className="p-5"><h3 className="mb-3 font-semibold">Adresse e-mail</h3><ChangeEmail current={user.email ?? ""} /></div>
        <div className="p-5"><h3 className="mb-1 font-semibold">Sessions</h3><p className="mb-3 text-sm text-slate">Utile si vous avez perdu un téléphone ou utilisé un appareil partagé.</p><SignOutEverywhere /></div>
      </section>

      <section className="card p-5"><h2 className="font-semibold">Mes données personnelles</h2>
        <p className="mb-3 mt-1 text-sm text-slate">Téléchargez toutes les données liées à votre compte (profil, adresses, commandes, avis, messages, réclamations). Pour les corriger, modifiez votre profil ; pour les effacer, supprimez votre compte ci-dessous.</p>
        <a href="/api/mes-donnees" className="btn btn-secondary press" download>Télécharger mes données</a>
        <p className="mt-3 text-xs text-slate">Voir la <a href="/aide/confidentialite" className="link">politique de confidentialité</a>.</p></section>
      <section className="card border-danger/30 p-5">
        <h2 className="font-semibold text-danger">Supprimer mon compte</h2>
        <p className="mb-3 mt-1 text-sm text-slate">Vos informations personnelles, adresses et favoris seront effacés. Les commandes passées sont conservées de façon anonyme pour les vendeurs concernés. Si vous avez une boutique, contactez d'abord l'assistance.</p>
        <ActionForm action={deleteAccountAction} submitLabel="Supprimer définitivement" danger>
          <div><label className="label" htmlFor="confirm">Saisissez SUPPRIMER pour confirmer</label><input id="confirm" name="confirm" className="field" autoComplete="off" /></div>
        </ActionForm>
      </section>
    </div>
  );
}
