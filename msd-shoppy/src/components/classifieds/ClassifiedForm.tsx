"use client";
import { ActionForm } from "@/components/account/forms";
import { createClassifiedAction } from "@/app/actions/classifieds";
import { CL_CATEGORIES, CL_KINDS } from "@/lib/classifieds";

/** Formulaire de publication : demande (« je cherche ») ou offre (« je propose »). */
export function ClassifiedForm({ regions }: { regions: string[] }) {
  return (
    <ActionForm action={createClassifiedAction} submitLabel="Publier l'annonce" className="card space-y-4 p-5">
      <fieldset><legend className="label">Vous…</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["demande", "offre"] as const).map((k, i) => (
            <label key={k} className="press flex cursor-pointer items-center gap-2 rounded-xl border border-line p-3 has-[:checked]:border-orange-strong has-[:checked]:bg-orange-soft">
              <input type="radio" name="kind" value={k} defaultChecked={i === 0} className="accent-[var(--color-orange)]" />
              <span className="font-semibold">{CL_KINDS[k]}</span><span className="text-xs text-slate">{k === "demande" ? "un service, une personne" : "mes services"}</span>
            </label>))}
        </div>
      </fieldset>
      <div><label className="label" htmlFor="category">Catégorie</label>
        <select id="category" name="category" className="field" defaultValue="transport">{CL_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></div>
      <div><label className="label" htmlFor="title">Titre</label>
        <input id="title" name="title" required minLength={5} maxLength={80} placeholder="Ex. Je cherche un chauffeur pour le week-end" className="field" /></div>
      <div><label className="label" htmlFor="body">Description</label>
        <textarea id="body" name="body" required minLength={10} maxLength={1500} rows={5} placeholder="Précisez le besoin : dates, horaires, lieu, expérience demandée…" className="field" /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="region">Région</label>
          <select id="region" name="region" required className="field" defaultValue=""><option value="" disabled>Choisir</option>{regions.map((r) => <option key={r} value={r}>{r}</option>)}</select></div>
        <div><label className="label" htmlFor="city">Ville ou quartier</label><input id="city" name="city" maxLength={60} className="field" /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="budget">Budget ou tarif (FCFA, facultatif)</label><input id="budget" name="budget" inputMode="numeric" maxLength={9} className="field" /></div>
        <div><label className="label" htmlFor="phone">Votre numéro (WhatsApp ou appel)</label><input id="phone" name="phone" type="tel" required placeholder="77 123 45 67" className="field" /></div>
      </div>
      <p className="hint">Votre numéro n'est jamais affiché en clair : seuls les membres connectés peuvent le voir, annonce par annonce. L'annonce reste en ligne 30 jours.</p>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="terms" className="mt-1" required />
        <span>Mon annonce est honnête et légale (pas d'arme, de drogue, de faux papiers ni de demande de paiement d'avance). Je respecte les <a href="/aide/conditions" className="link">conditions d'utilisation</a>.</span></label>
    </ActionForm>
  );
}
