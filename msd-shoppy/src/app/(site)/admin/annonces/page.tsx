import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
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
          <span className="text-2xl" aria-hidden="true">{a.emoji}</span>
          <span className="min-w-0 flex-1"><b className="block">{a.title}</b><span className="text-sm text-slate">{a.subtitle} · {a.href}</span></span>
          <AdminButton tone="secondary" label={a.active ? "Masquer" : "Afficher"} action={toggleAnnouncementAction.bind(null, a.id, !a.active)} />
          <AdminButton tone="secondary" label="Supprimer" action={deleteAnnouncementAction.bind(null, a.id)} confirmText="Supprimer cette annonce ?" />
        </li>))}</ul>
      <ActionForm action={createAnnouncementAction} submitLabel="Publier l'annonce" className="card space-y-3 p-5">
        <h2 className="font-semibold">Nouvelle annonce</h2>
        <div className="grid gap-3 sm:grid-cols-[80px_1fr]">
          <div><label className="label" htmlFor="emoji">Émoji</label><input id="emoji" name="emoji" maxLength={8} className="field text-center" placeholder="🎉" /></div>
          <div><label className="label" htmlFor="title">Titre</label><input id="title" name="title" maxLength={60} required className="field" /></div>
        </div>
        <div><label className="label" htmlFor="subtitle">Texte court</label><input id="subtitle" name="subtitle" maxLength={120} className="field" /></div>
        <div><label className="label" htmlFor="href">Lien</label><input id="href" name="href" defaultValue="/explorer" className="field" /></div>
      </ActionForm>
    </div>
  );
}
