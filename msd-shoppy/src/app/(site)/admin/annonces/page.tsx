import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { ActionForm } from "@/components/account/forms";
import { AdminButton } from "@/components/admin/AdminButton";
import { createAnnouncementAction, deleteAnnouncementAction, toggleAnnouncementAction } from "@/app/actions/announcements";

export const metadata = { title: "Annonces de l'accueil" };

export default async function AdminAnnouncementsPage() {
  const sb = await supabaseServer();
  const { data } = await sb.from("home_announcements").select("*").order("position");
  return (
    <div className="space-y-6">
      <PageTitle title="Annonces de l'accueil" subtitle="Cartes affichées en haut de l'accueil, sous la recherche (6 au maximum)." />
      <ul className="space-y-2">{(data ?? []).map((a) => (
        <li key={a.id} className="card flex flex-wrap items-center gap-3 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-soft text-orange-text" aria-hidden="true">{/^[a-z-]+$/.test(a.emoji) ? <Icon name={a.emoji} size={20} /> : a.emoji}</span>
          <span className="min-w-0 flex-1"><b className="block">{a.title}</b><span className="text-sm text-slate">{a.subtitle} · {a.href}</span></span>
          <AdminButton tone="secondary" label={a.active ? "Masquer" : "Afficher"} action={toggleAnnouncementAction.bind(null, a.id, !a.active)} />
          <AdminButton tone="secondary" label="Supprimer" action={deleteAnnouncementAction.bind(null, a.id)} confirmText="Supprimer cette annonce ?" />
        </li>))}</ul>
      <ActionForm action={createAnnouncementAction} submitLabel="Publier l'annonce" className="card space-y-3 p-5">
        <h2 className="font-semibold">Nouvelle annonce</h2>
        <div className="grid gap-3 sm:grid-cols-[150px_1fr]">
          <div><label className="label" htmlFor="emoji">Icône</label><select id="emoji" name="emoji" className="field">
            {[["tag", "Promo"], ["truck", "Livraison"], ["package", "Commande"], ["image", "Photo"], ["store", "Boutique"], ["star", "Avis"], ["shield", "Confiance"], ["wallet", "Paiement"], ["bell", "Info"], ["sparkles", "Nouveau"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></div>
          <div><label className="label" htmlFor="title">Titre</label><input id="title" name="title" maxLength={60} required className="field" /></div>
        </div>
        <div><label className="label" htmlFor="subtitle">Texte court</label><input id="subtitle" name="subtitle" maxLength={120} className="field" /></div>
        <div><label className="label" htmlFor="href">Lien</label><input id="href" name="href" defaultValue="/explorer" className="field" /></div>
      </ActionForm>
    </div>
  );
}
