import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { icon3d } from "@/lib/icons3d";
import { ActionForm } from "@/components/account/forms";
import { AdminButton } from "@/components/admin/AdminButton";
import { createAnnouncementAction, deleteAnnouncementAction, moveAnnouncementAction, toggleAnnouncementAction, updateAnnouncementAction } from "@/app/actions/announcements";

export const metadata = { title: "Annonces de l'accueil" };

const ICONS = [["tag", "Promo"], ["truck", "Livraison"], ["package", "Commande"], ["image", "Photo"], ["store", "Boutique"], ["star", "Avis"], ["shield", "Confiance"], ["wallet", "Paiement"], ["bell", "Info"], ["sparkles", "Nouveau"], ["message", "Messages"], ["heart", "Favoris"], ["search", "Recherche"], ["phone", "Téléphone"], ["gift", "Cadeau"], ["mega", "Annonce"], ["fire", "Tendance"], ["key", "Location"], ["job", "Emploi"]];

function Fields({ a }: { a?: { id: string; title: string; subtitle: string; href: string; emoji: string } }) {
  const p = a ? `-${a.id}` : "";
  return (<>
    {a && <input type="hidden" name="id" value={a.id} />}
    <div className="grid gap-3 sm:grid-cols-[150px_1fr]">
      <div><label className="label" htmlFor={`emoji${p}`}>Icône</label><select id={`emoji${p}`} name="emoji" defaultValue={a?.emoji || "tag"} className="field">
        {ICONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select></div>
      <div><label className="label" htmlFor={`title${p}`}>Titre</label><input id={`title${p}`} name="title" maxLength={60} required defaultValue={a?.title} className="field" /></div>
    </div>
    <div><label className="label" htmlFor={`subtitle${p}`}>Texte court</label><input id={`subtitle${p}`} name="subtitle" maxLength={120} defaultValue={a?.subtitle} className="field" /></div>
    <div><label className="label" htmlFor={`href${p}`}>Lien (page ouverte au toucher)</label><input id={`href${p}`} name="href" defaultValue={a?.href ?? "/explorer"} className="field" /></div>
  </>);
}

export default async function AdminAnnouncementsPage() {
  const sb = await supabaseServer();
  const { data } = await sb.from("home_announcements").select("*").order("position");
  return (
    <div className="space-y-6">
      <PageTitle title="Annonces de l'accueil" subtitle="Barre d'annonces de l'accueil : une annonce à la fois, défilement automatique toutes les 4 secondes, dans l'ordre ci-dessous (6 au maximum)." />
      <ul className="space-y-2">{(data ?? []).map((a) => (
        <li key={a.id} className="card flex flex-wrap items-center gap-3 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-soft text-orange-text" aria-hidden="true">{icon3d(a.emoji)
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={icon3d(a.emoji)!} alt="" width={30} height={30} /> : <Icon name={/^[a-z-]+$/.test(a.emoji) ? a.emoji : "bell"} size={20} />}</span>
          <span className="min-w-0 flex-1"><b className="block">{a.title}</b><span className="text-sm text-slate">{a.subtitle} · {a.href}</span></span>
          <AdminButton tone="secondary" label="Monter" action={moveAnnouncementAction.bind(null, a.id, -1)} />
          <AdminButton tone="secondary" label="Descendre" action={moveAnnouncementAction.bind(null, a.id, 1)} />
          <AdminButton tone="secondary" label={a.active ? "Masquer" : "Afficher"} action={toggleAnnouncementAction.bind(null, a.id, !a.active)} />
          <AdminButton tone="secondary" label="Supprimer" action={deleteAnnouncementAction.bind(null, a.id)} confirmText="Supprimer cette annonce ?" />
          <details className="w-full"><summary className="link cursor-pointer text-sm font-semibold">Modifier</summary>
            <ActionForm action={updateAnnouncementAction} submitLabel="Enregistrer" className="mt-3 space-y-3"><Fields a={a} /></ActionForm>
          </details>
        </li>))}</ul>
      <ActionForm action={createAnnouncementAction} submitLabel="Publier l'annonce" className="card space-y-3 p-5">
        <h2 className="font-semibold">Nouvelle annonce</h2>
        <Fields />
      </ActionForm>
    </div>
  );
}
