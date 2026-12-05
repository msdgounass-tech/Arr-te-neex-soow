"use client";
import { useActionState, useState, useTransition } from "react";
import { createClassifiedAction } from "@/app/actions/classifieds";
import { compressImage } from "@/lib/compress";
import { Icon } from "@/components/ui/Icon";
import { CL_CATEGORIES } from "@/lib/classifieds";
import { AiBadge } from "@/components/ai/AiBadge";

/** Formulaire de publication : demande (« je cherche ») ou offre (« je propose »), avec 3 photos facultatives. */
const KIND_LABEL = { demande: ["Je cherche", "un service, une personne, un emploi…"], offre: ["Je propose", "mes services, un emploi, mon savoir-faire…"],
  loue: ["Je loue", "voiture, sono, tente, bagages, matériel…"], cherche_location: ["Je cherche à louer", "un objet, un véhicule, du matériel…"],
  flash: ["Vente flash", "je vends un article à prix réduit pendant quelques heures, sans boutique"] } as const;

export function ClassifiedForm({ regions, initialKind = "demande" }: { regions: string[]; initialKind?: keyof typeof KIND_LABEL }) {
  const [kind, setKind] = useState<keyof typeof KIND_LABEL>(initialKind);
  const [category, setCategory] = useState(initialKind === "flash" ? "materiel" : "transport");
  const [regular, setRegular] = useState(""); const [flashP, setFlashP] = useState("");
  const pct = Number(regular) > 0 && Number(flashP) > 0 && Number(flashP) < Number(regular) ? Math.round((1 - Number(flashP) / Number(regular)) * 100) : null;
  const [title, setTitle] = useState(""); const [body, setBody] = useState(""); const [unit, setUnit] = useState("jour");
  // Shoppy AI : quelques mots → type, catégorie, titre, description et liste de ce qu'il manque. L'auteur relit avant de publier.
  const [notes, setNotes] = useState(""); const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState<string | null>(null); const [missing, setMissing] = useState<string[] | null>(null);
  async function askAi() {
    const text = notes.trim() || [title, body].filter(Boolean).join("\n");
    if (text.length < 5) { setAiErr("Écrivez d'abord quelques mots sur ce que vous cherchez ou proposez."); return; }
    setAiBusy(true); setAiErr(null);
    const r = await fetch("/api/ai/annonce", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notes: text }) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setAiBusy(false);
    if (!r || !r.ok || !j?.result) { setAiErr(j?.error ?? "Shoppy AI n'a pas pu répondre. Réessayez."); return; }
    const d = j.result as { kind: keyof typeof KIND_LABEL; category: string; rent_unit: string | null; title: string; body: string; missing: string[] };
    setKind(d.kind); setCategory(d.category); setTitle(d.title); setBody(d.body); if (d.rent_unit) setUnit(d.rent_unit); setMissing(d.missing);
  }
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
      <section className="ai-surface space-y-2 p-4" aria-label="Rédiger avec Shoppy AI">
        <AiBadge />
        <p className="text-sm font-semibold">Dites-le simplement, Shoppy AI rédige l'annonce pour vous.</p>
        <textarea className="field" rows={2} maxLength={1500} value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="Ex. je cherche un chauffeur pour samedi à Thiès, mariage, 25 000 F" aria-label="Décrivez votre besoin en quelques mots" />
        <button type="button" className="btn btn-sm btn-primary press" disabled={aiBusy} onClick={() => void askAi()}>{aiBusy ? "Shoppy AI rédige…" : title || body ? "Améliorer avec Shoppy AI" : "Rédiger avec Shoppy AI"}</button>
        {aiErr && <p role="alert" className="text-sm text-danger">{aiErr}</p>}
        {missing && (missing.length ? <div className="rounded-xl bg-white p-3 text-sm"><b>Pour une annonce complète, ajoutez :</b>
          <ul className="mt-1 list-inside list-disc text-slate">{missing.map((m) => <li key={m}>{m}</li>)}</ul></div>
          : <p className="text-sm text-success">Annonce complète. Relisez-la puis publiez.</p>)}
        <p className="text-xs text-slate">Relisez toujours le texte proposé : vous restez responsable de votre annonce. 5 aides par jour.</p>
      </section>
      <fieldset><legend className="label">Vous…</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["demande", "offre", "loue", "cherche_location", "flash"] as const).map((k) => (
            <label key={k} className={`press flex cursor-pointer ${k === "flash" ? "col-span-2" : ""} flex-col rounded-xl border border-line p-3 has-[:checked]:border-orange-strong has-[:checked]:bg-orange-soft`}>
              <span className="flex items-center gap-2"><input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} /><span className="font-semibold">{KIND_LABEL[k][0]}</span></span>
              <span className="text-xs text-slate">{KIND_LABEL[k][1]}</span>
            </label>))}
        </div>
      </fieldset>
      <div><label className="label" htmlFor="category">Catégorie</label>
        <select id="category" name="category" className="field" value={category} onChange={(e) => setCategory(e.target.value)}>{CL_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></div>
      <div><label className="label" htmlFor="title">Titre</label>
        <input id="title" name="title" required minLength={5} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === "flash" ? "Ex. iPhone 12 128 Go, très bon état" : "Ex. Je cherche un chauffeur pour le week-end"} className="field" /></div>
      <div><label className="label" htmlFor="body">Description</label>
        <textarea id="body" name="body" required minLength={10} maxLength={1500} rows={5} value={body} onChange={(e) => setBody(e.target.value)} placeholder={kind === "flash" ? "État, taille ou modèle, accessoires fournis, remise en main propre ou livraison…" : "Précisez le besoin : dates, horaires, lieu, expérience demandée…"} className="field" /></div>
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
      {kind === "flash" && (
        <fieldset className="rounded-2xl border border-orange-strong/30 bg-orange-soft/60 p-4">
          <legend className="px-1 text-sm font-bold text-orange-text">Prix de la vente flash</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="label" htmlFor="regular_price">Prix normal (FCFA)</label>
              <input id="regular_price" name="regular_price" inputMode="numeric" maxLength={9} required value={regular} onChange={(e) => setRegular(e.target.value.replace(/\D/g, ""))} className="field" /></div>
            <div><label className="label" htmlFor="flash_price">Prix flash (FCFA)</label>
              <input id="flash_price" name="flash_price" inputMode="numeric" maxLength={9} required value={flashP} onChange={(e) => setFlashP(e.target.value.replace(/\D/g, ""))} className="field" /></div>
            <div><label className="label" htmlFor="hours">Durée</label>
              <select id="hours" name="hours" className="field" defaultValue="24"><option value="6">6 heures</option><option value="12">12 heures</option><option value="24">24 heures</option><option value="48">2 jours</option><option value="72">3 jours</option></select></div>
          </div>
          <p className="hint mt-2">{pct != null ? `Réduction affichée : −${pct} %. ` : ""}Réduction de 5 % à 90 %. L'annonce s'affiche dans « Ventes flash » puis disparaît à la fin de la durée. Elle compte dans vos 5 publications gratuites du mois.</p>
        </fieldset>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {kind !== "flash" && <div><label className="label" htmlFor="budget">{kind === "loue" || kind === "cherche_location" ? "Prix de location (FCFA, facultatif)" : "Budget ou tarif (FCFA, facultatif)"}</label>
          <div className="flex gap-2"><input id="budget" name="budget" inputMode="numeric" maxLength={9} className="field" />
            {(kind === "loue" || kind === "cherche_location") && <select name="rent_unit" aria-label="Par" className="field w-28 shrink-0" value={unit} onChange={(e) => setUnit(e.target.value)}><option value="jour">/ jour</option><option value="semaine">/ semaine</option><option value="mois">/ mois</option></select>}</div></div>}
        <div><label className="label" htmlFor="phone">Votre numéro (WhatsApp ou appel)</label><input id="phone" name="phone" type="tel" required placeholder="77 123 45 67" className="field" /></div>
      </div>
      <p className="hint">Votre numéro n'est jamais affiché en clair : seuls les membres connectés peuvent le voir, annonce par annonce. {kind === "flash" ? "La vente flash reste en ligne pendant la durée choisie." : "L'annonce reste en ligne 30 jours."}</p>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="terms" className="mt-1" required />
        <span>Mon annonce est honnête et légale (pas d'arme, de drogue, de faux papiers ni de demande de paiement d'avance). Je respecte les <a href="/aide/conditions" className="link">conditions d'utilisation</a>.</span></label>
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      <button type="submit" disabled={pending} className="btn btn-primary press w-full">{pending ? "Publication…" : kind === "flash" ? "Lancer ma vente flash" : "Publier l'annonce"}</button>
    </form>
  );
}
