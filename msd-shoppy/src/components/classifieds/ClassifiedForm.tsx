"use client";
import { useActionState, useState, useTransition } from "react";
import { createClassifiedAction } from "@/app/actions/classifieds";
import { compressImage } from "@/lib/compress";
import { Icon } from "@/components/ui/Icon";
import { CL_CATEGORIES } from "@/lib/classifieds";

/** Formulaire de publication : demande (« je cherche ») ou offre (« je propose »), avec 3 photos facultatives. */
const KIND_LABEL = { demande: ["Je cherche", "un service, une personne, un emploi…"], offre: ["Je propose", "mes services, un emploi, mon savoir-faire…"],
  loue: ["Je loue", "voiture, sono, tente, bagages, matériel…"], cherche_location: ["Je cherche à louer", "un objet, un véhicule, du matériel…"] } as const;

export function ClassifiedForm({ regions }: { regions: string[] }) {
  const [kind, setKind] = useState<keyof typeof KIND_LABEL>("demande");
  const [state, formAction] = useActionState(createClassifiedAction, null);
  const [pending, start] = useTransition();
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [err, setErr] = useState<string | null>(null);

  async function addPhotos(list: FileList | null) {
    setErr(null);
    const picked = Array.from(list ?? []).filter((f) => f.type.startsWith("image/")).slice(0, 3 - photos.length);
    for (const f of picked) {
      try { const c = await compressImage(f); setPhotos((p) => [...p, { file: c.file, url: URL.createObjectURL(c.file) }].slice(0, 3)); }
      catch (e) { setErr((e as Error).message); }
    }
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.delete("photos-picker");
    for (const p of photos) fd.append("photos", p.file);
    start(() => formAction(fd));
  }
  const error = err ?? (state && !state.ok ? state.error : null);
  return (
    <form onSubmit={submit} className="card space-y-4 p-5" noValidate>
      <fieldset><legend className="label">Vous…</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["demande", "offre", "loue", "cherche_location"] as const).map((k, i) => (
            <label key={k} className="press flex cursor-pointer flex-col rounded-xl border border-line p-3 has-[:checked]:border-orange-strong has-[:checked]:bg-orange-soft">
              <span className="flex items-center gap-2"><input type="radio" name="kind" value={k} defaultChecked={i === 0} onChange={() => setKind(k)} /><span className="font-semibold">{KIND_LABEL[k][0]}</span></span>
              <span className="text-xs text-slate">{KIND_LABEL[k][1]}</span>
            </label>))}
        </div>
      </fieldset>
      <div><label className="label" htmlFor="category">Catégorie</label>
        <select id="category" name="category" className="field" defaultValue="transport">{CL_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></div>
      <div><label className="label" htmlFor="title">Titre</label>
        <input id="title" name="title" required minLength={5} maxLength={80} placeholder="Ex. Je cherche un chauffeur pour le week-end" className="field" /></div>
      <div><label className="label" htmlFor="body">Description</label>
        <textarea id="body" name="body" required minLength={10} maxLength={1500} rows={5} placeholder="Précisez le besoin : dates, horaires, lieu, expérience demandée…" className="field" /></div>
      <div>
        <span className="label">Photos (facultatif, 3 au plus)</span>
        <div className="grid grid-cols-3 gap-2">
          {photos.map((p, i) => (
            <div key={p.url} className="relative aspect-square overflow-hidden rounded-xl bg-mist">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              <button type="button" aria-label={`Retirer la photo ${i + 1}`} onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))}
                className="press absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-danger shadow-sm"><Icon name="trash" size={15} /></button>
            </div>))}
          {photos.length < 3 && (
            <label className="press grid aspect-square cursor-pointer place-items-center rounded-xl border-2 border-dashed border-line text-slate hover:border-orange-strong">
              <span className="flex flex-col items-center gap-1 text-xs"><Icon name="image" size={24} />Ajouter</span>
              <input type="file" name="photos-picker" accept="image/*" multiple className="sr-only" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
            </label>)}
        </div>
        <p className="hint mt-1">Une photo du véhicule, du logement, du travail réalisé… attire beaucoup plus de réponses.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="region">Région</label>
          <select id="region" name="region" required className="field" defaultValue=""><option value="" disabled>Choisir</option>{regions.map((r) => <option key={r} value={r}>{r}</option>)}</select></div>
        <div><label className="label" htmlFor="city">Ville ou quartier</label><input id="city" name="city" maxLength={60} className="field" /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="budget">{kind === "loue" || kind === "cherche_location" ? "Prix de location (FCFA, facultatif)" : "Budget ou tarif (FCFA, facultatif)"}</label>
          <div className="flex gap-2"><input id="budget" name="budget" inputMode="numeric" maxLength={9} className="field" />
            {(kind === "loue" || kind === "cherche_location") && <select name="rent_unit" aria-label="Par" className="field w-28 shrink-0" defaultValue="jour"><option value="jour">/ jour</option><option value="semaine">/ semaine</option><option value="mois">/ mois</option></select>}</div></div>
        <div><label className="label" htmlFor="phone">Votre numéro (WhatsApp ou appel)</label><input id="phone" name="phone" type="tel" required placeholder="77 123 45 67" className="field" /></div>
      </div>
      <p className="hint">Votre numéro n'est jamais affiché en clair : seuls les membres connectés peuvent le voir, annonce par annonce. L'annonce reste en ligne 30 jours.</p>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="terms" className="mt-1" required />
        <span>Mon annonce est honnête et légale (pas d'arme, de drogue, de faux papiers ni de demande de paiement d'avance). Je respecte les <a href="/aide/conditions" className="link">conditions d'utilisation</a>.</span></label>
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      <button type="submit" disabled={pending} className="btn btn-primary press w-full">{pending ? "Publication…" : "Publier l'annonce"}</button>
    </form>
  );
}
