import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle, Pill } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { ActionForm } from "@/components/account/forms";
import { AdminButton } from "@/components/admin/AdminButton";
import { cancelBroadcastAction, createBroadcastAction } from "@/app/actions/admin-control";
import { pushConfigured } from "@/lib/push";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Messages aux utilisateurs" };
export const maxDuration = 60;

const AUDIENCE: Record<string, string> = { all: "Tout le monde", buyers: "Clients (sans boutique)", sellers: "Vendeurs" };
const IDEAS = [
  ["Bonne fête {prenom} !", "Pour la fête, profitez des ventes flash de Shoppy by MSD.", "/ventes-flash"],
  ["{prenom}, votre panier vous attend", "Les articles de votre panier sont toujours disponibles. Finalisez votre commande.", "/panier"],
  ["Nouveau sur Shoppy by MSD", "Découvrez les nouvelles boutiques et les produits tendance de la semaine.", "/explorer?tri=popular"],
];

export default async function AdminMessagesPage() {
  const sb = await supabaseServer();
  const [{ data: list }, { data: all }, { data: promo }] = await Promise.all([
    sb.from("admin_broadcasts").select("*").order("created_at", { ascending: false }).limit(50),
    sb.rpc("admin_broadcast_reach", { p_audience: "all", p_promotional: false }),
    sb.rpc("admin_broadcast_reach", { p_audience: "all", p_promotional: true })]);
  const r = (all ?? {}) as { accounts?: number; devices?: number }, rp = (promo ?? {}) as { accounts?: number; devices?: number };
  const rows = (list ?? []) as { id: string; title: string; body: string; href: string | null; audience: string; promotional: boolean; push: boolean;
    scheduled_at: string; status: "scheduled" | "sent" | "cancelled"; recipients: number | null; push_sent: number | null; push_status: string }[];
  return (
    <div className="space-y-6">
      <PageTitle title="Messages aux utilisateurs" subtitle="Rappels, promotions, fêtes : dans la cloche de chaque compte et en notification sur les téléphones qui l'ont activée." />
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Comptes joignables", r.accounts ?? 0, "user"], ["Acceptent les promotions", rp.accounts ?? 0, "tag"], ["Téléphones avec notifications", r.devices ?? 0, "bell"]].map(([l, n, ic]) => (
          <div key={String(l)} className="card flex items-center gap-3 p-4"><span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-soft text-orange-text"><Icon name={String(ic)} size={20} /></span>
            <span><b className="block text-xl">{String(n)}</b><span className="text-xs text-slate">{String(l)}</span></span></div>))}
      </div>
      {!pushConfigured() && <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">Notifications du téléphone non configurées : les messages arrivent seulement dans la cloche.</p>}

      <section className="card p-5 md:p-6">
        <h2 className="font-semibold">Nouveau message</h2>
        <p className="mt-1 text-sm text-slate">Écrivez <code className="rounded bg-mist px-1">{"{prenom}"}</code> pour afficher le prénom de chaque personne. Exemples :</p>
        <ul className="mt-2 grid gap-2 text-xs text-slate md:grid-cols-3">{IDEAS.map(([t, b]) => <li key={t} className="rounded-xl bg-mist p-3"><b className="block text-ink">{t}</b>{b}</li>)}</ul>
        <ActionForm action={createBroadcastAction} submitLabel="Envoyer le message" className="mt-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div><label className="label" htmlFor="title">Titre</label><input id="title" name="title" maxLength={80} required className="field" placeholder="Bonne fête {prenom} !" /></div>
            <div><label className="label" htmlFor="href">Page ouverte au toucher</label><input id="href" name="href" maxLength={200} className="field" placeholder="/ventes-flash" /></div>
          </div>
          <div><label className="label" htmlFor="body">Message (300 caractères)</label><textarea id="body" name="body" maxLength={300} required className="field min-h-24" placeholder="Bonjour {prenom}, …" /></div>
          <div className="grid gap-4 md:grid-cols-3">
            <div><label className="label" htmlFor="audience">Destinataires</label><select id="audience" name="audience" className="field">{Object.entries(AUDIENCE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            <div><label className="label" htmlFor="kind">Type</label><select id="kind" name="kind" className="field">
              <option value="promo">Promotion, fête, bon plan (seulement ceux qui acceptent)</option><option value="service">Information importante (tous les comptes)</option></select></div>
            <div><label className="label" htmlFor="when">Programmer (heure de Dakar, facultatif)</label><input id="when" name="when" type="datetime-local" className="field" /></div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="push" defaultChecked className="h-4 w-4 accent-[var(--color-orange-strong)]" /> Envoyer aussi en notification sur les téléphones</label>
        </ActionForm>
      </section>

      <section className="card p-5"><h2 className="font-semibold">Historique</h2>
        {rows.length ? <ul className="mt-3 divide-y divide-line">{rows.map((b) => (
          <li key={b.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
            <span className="min-w-0 flex-1"><b>{b.title}</b><span className="block text-slate">{b.body}</span>
              <span className="mt-1 block text-xs text-slate">{AUDIENCE[b.audience]} · {b.promotional ? "promotion" : "information"} · {b.status === "scheduled" ? `programmé le ${formatDate(b.scheduled_at, true)}` : formatDate(b.scheduled_at, true)}
                {b.status === "sent" && ` · ${b.recipients ?? 0} compte(s)${b.push ? ` · ${b.push_status === "done" ? `${b.push_sent ?? 0} téléphone(s)` : "téléphones en cours"}` : ""}`}</span></span>
            <span className="flex items-center gap-2"><Pill tone={b.status === "sent" ? "success" : b.status === "scheduled" ? "warning" : "neutral"}>{b.status === "sent" ? "Envoyé" : b.status === "scheduled" ? "Programmé" : "Annulé"}</Pill>
              {b.status === "scheduled" && <AdminButton label="Annuler" tone="danger" confirmText="Annuler cet envoi programmé ?" action={cancelBroadcastAction.bind(null, b.id)} />}</span>
          </li>))}</ul> : <p className="mt-2 text-sm text-slate">Aucun message envoyé pour le moment.</p>}
      </section>
    </div>
  );
}
