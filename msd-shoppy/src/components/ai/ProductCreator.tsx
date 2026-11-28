"use client";
import { useState } from "react";
import { compressImage } from "@/lib/compress";
import { useAi } from "@/components/ai/useAi";
import { AiError, CopyBlock, Thinking, UsageLine } from "@/components/ai/AiBits";
import { Icon } from "@/components/ui/Icon";
import { toast } from "@/components/ui/toast";
import { useRouter } from "next/navigation";
import { createDraftFromAiAction } from "@/app/actions/ai";

type Out = { title: string; description: string; category: string | null; keywords: string[]; selling_points: string[]; to_verify: string[]; detected_product: string | null; visible_features: string[]; presentation_tips: string[] };
type Prod = { id: string; title: string; description: string; price: number };

async function toBase64(file: File) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function ProductCreator({ products, categories, canTranslate, initialId }: { products: Prod[]; categories: Record<string, string>; canTranslate: boolean; initialId?: string }) {
  const ai = useAi<Out>("product_content");
  const tr = useAi<{ text: string; note: string | null }>("translate");
  const [notes, setNotes] = useState(""); const [existing, setExisting] = useState(initialId && products.some((p) => p.id === initialId) ? initialId : "");
  const [draft, setDraft] = useState({ price: "", stock: "", saving: false, error: "" });
  const router = useRouter();
  const [photos, setPhotos] = useState<{ mediaType: "image/webp" | "image/jpeg" | "image/png"; data: string; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const MAX = 4;

  async function onFiles(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    const added: typeof photos = [];
    let failed = 0;
    try {
      for (const f of Array.from(list).slice(0, MAX - photos.length)) {
        if (!f.type.startsWith("image/")) { failed++; continue; }
        try {
          const { file } = await compressImage(f, 1024, 0.8);
          added.push({ mediaType: (["image/webp", "image/jpeg", "image/png"].includes(file.type) ? file.type : "image/jpeg") as "image/webp", data: await toBase64(file), url: URL.createObjectURL(file) });
        } catch { failed++; }
      }
      setPhotos((p) => [...p, ...added].slice(0, MAX));
      if (failed) toast(`${failed} photo(s) n'ont pas pu être lues. Essayez une photo JPEG ou PNG.`, "error", 5000);
    } finally { setBusy(false); }
  }
  function submit() {
    const p = products.find((x) => x.id === existing);
    void ai.run({ notes: [notes, p ? `Description actuelle : ${p.description}` : ""].filter(Boolean).join("\n"), title: p?.title ?? "", price: p?.price, images: photos.map(({ mediaType, data }) => ({ mediaType, data })) });
  }
  const r = ai.result;
  return (
    <div className="space-y-5">
      <section className="card space-y-4 p-5">
        <div>
          <span className="label">Photos du produit (jusqu'à {MAX}, recommandées)</span>
          {photos.length > 0 && (
            <ul className="mb-3 flex flex-wrap gap-2">{photos.map((ph, i) => (
              <li key={ph.url} className="relative">
                <img src={ph.url} alt={`Photo ${i + 1}`} className="h-20 w-20 rounded-xl object-cover" />
                <button type="button" aria-label={`Retirer la photo ${i + 1}`} onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))}
                  className="press absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-ink text-white"><Icon name="x" size={14} /></button>
              </li>))}</ul>
          )}
          {photos.length < MAX && (
            <div className="flex flex-wrap gap-2">
              <label className="btn btn-secondary press cursor-pointer"><Icon name="image" size={18} /> Galerie
                <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }} /></label>
              <label className="btn btn-secondary press cursor-pointer"><Icon name="upload" size={18} /> Appareil photo
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }} /></label>
            </div>
          )}
          {busy && <p className="mt-2 text-xs text-slate">Préparation des photos…</p>}
          <p className="mt-2 text-xs text-slate">Plusieurs angles (face, dos, détail, étiquette) aident Shoppy AI à mieux décrire le produit.</p>
        </div>
        {products.length > 0 && <div><label className="label" htmlFor="existing">Ou améliorer une fiche existante</label>
          <select id="existing" className="field" value={existing} onChange={(e) => setExisting(e.target.value)}>
            <option value="">— Nouveau produit —</option>{products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></div>}
        <div><label className="label" htmlFor="notes">Ce que vous savez du produit</label>
          <textarea id="notes" className="field min-h-24" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex. : sac en cuir de Ngaye, fait main, 3 couleurs, livraison Dakar 24 h" /></div>
        <button type="button" className="btn btn-primary press" disabled={ai.loading || busy} onClick={submit}>{ai.loading ? "Patientez…" : "Proposer une fiche"}</button>
        {ai.loading && <Thinking />}<AiError message={ai.error} /><UsageLine usage={ai.usage} cached={ai.cached} id={ai.id} />
      </section>
      {r && (
        <section className="space-y-3" aria-live="polite">
          {r.detected_product && <p className="text-sm text-slate">Produit identifié sur la photo : <b className="text-ink">{r.detected_product}</b></p>}
          {r.to_verify.length > 0 && <div className="rounded-2xl bg-warning-soft p-3 text-sm text-warning"><b>À vérifier avant de publier :</b><ul className="ml-4 mt-1 list-disc">{r.to_verify.map((t) => <li key={t}>{t}</li>)}</ul></div>}
          <CopyBlock label="Titre" text={r.title} />
          <CopyBlock label="Description" text={r.description} onTranslate={canTranslate ? (t) => void tr.run({ text: r.description, target: t }) : undefined} />
          {tr.loading && <Thinking label="Traduction en cours…" />}<AiError message={tr.error} />
          {tr.result && <CopyBlock key={tr.result.text} label="Traduction" text={tr.result.text} />}
          {tr.result?.note && <p className="text-xs text-slate">{tr.result.note}</p>}
          {r.visible_features?.length > 0 && <div className="card p-4 text-sm"><b>Caractéristiques visibles sur les photos</b><ul className="ml-4 mt-1 list-disc">{r.visible_features.map((f) => <li key={f}>{f}</li>)}</ul></div>}
          {r.presentation_tips?.length > 0 && <div className="card p-4 text-sm"><b>Conseils de présentation</b><ul className="ml-4 mt-1 list-disc">{r.presentation_tips.map((f) => <li key={f}>{f}</li>)}</ul></div>}
          <div className="card p-4 text-sm"><p><b>Catégorie proposée :</b> {r.category ? categories[r.category] ?? r.category : "aucune ne correspond"}</p>
            <p className="mt-2"><b>Mots-clés :</b> {r.keywords.join(", ")}</p>
            <p className="mt-2"><b>Arguments de vente :</b></p><ul className="ml-4 list-disc">{r.selling_points.map((s) => <li key={s}>{s}</li>)}</ul></div>
          {existing ? (
            <p className="text-sm text-slate">Copiez les textes dans votre <a href={`/vendeur/produits/${existing}`} className="link">fiche produit</a>, puis relisez-les : rien n'est publié sans vous.</p>
          ) : (
            <section className="card space-y-3 p-4">
              <b className="block">Créer un brouillon avec ces textes</b>
              <p className="text-sm text-slate">Le produit est enregistré en brouillon, invisible des clients. Vous ajoutez ensuite vos photos, vérifiez et publiez.</p>
              <div className="grid grid-cols-2 gap-3">
                <label className="block"><span className="label">Prix de vente (F)</span><input type="number" min={1} inputMode="numeric" className="field" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} /></label>
                <label className="block"><span className="label">Quantité en stock</span><input type="number" min={0} inputMode="numeric" className="field" placeholder="Facultatif" value={draft.stock} onChange={(e) => setDraft({ ...draft, stock: e.target.value })} /></label>
              </div>
              {draft.error && <p role="alert" className="text-sm text-danger">{draft.error}</p>}
              <button type="button" className="btn btn-primary press" disabled={draft.saving} onClick={async () => {
                setDraft({ ...draft, saving: true, error: "" });
                const res = await createDraftFromAiAction({ title: r.title, description: r.description, category: r.category, price: Math.round(Number(draft.price)), stock: draft.stock === "" ? null : Math.round(Number(draft.stock)) });
                if (!res.ok) { setDraft((d) => ({ ...d, saving: false, error: res.error })); return; }
                toast(res.message ?? "Brouillon créé"); router.push(`/vendeur/produits/${res.id}`);
              }}>{draft.saving ? "Création…" : "Créer le brouillon"}</button>
              <p className="text-xs text-slate">Le titre et la description utilisés sont ceux affichés plus haut, tels que proposés. Vous pourrez les modifier sur la fiche.</p>
            </section>
          )}
        </section>
      )}
    </div>
  );
}
