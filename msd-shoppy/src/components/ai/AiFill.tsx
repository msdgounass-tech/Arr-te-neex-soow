"use client";
import { useState } from "react";
import { compressImage } from "@/lib/compress";
import { toast } from "@/components/ui/toast";
import { useAi } from "@/components/ai/useAi";
import { AiError, Thinking, UsageLine } from "@/components/ai/AiBits";
import { Icon } from "@/components/ui/Icon";

export type AiFillResult = { title: string; description: string; category: string | null; keywords: string[]; selling_points: string[];
  to_verify: string[]; detected_product: string | null; visible_features: string[]; presentation_tips: string[];
  photo_caption: string | null; focus: { x: number; y: number } | null };

async function toBase64(file: File) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Remplissage de la fiche par Shoppy AI, directement dans le formulaire produit. Le vendeur relit et enregistre lui-même. */
export function AiFill({ enabled, reason, context, onResult }: {
  enabled: boolean; reason?: string; context: { title: string; description: string; price: string };
  onResult: (r: AiFillResult, files: File[]) => void;
}) {
  const ai = useAi<AiFillResult>("product_content");
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [notes, setNotes] = useState("");
  const [open, setOpen] = useState(true);
  const MAX = 4;

  if (!enabled) return (
    <section className="flex items-start gap-3 rounded-2xl border border-line bg-white p-4 text-sm">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-mist"><Icon name="sparkles" size={18} /></span>
      <span><b className="block">Remplir avec Shoppy AI</b><span className="text-slate">{reason}</span></span>
    </section>);

  async function add(list: FileList | null) {
    if (!list) return;
    const picked = Array.from(list).filter((f) => f.type.startsWith("image/")).slice(0, MAX - files.length);
    setFiles((p) => [...p, ...picked.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, MAX));
  }
  async function run() {
    let images: { mediaType: "image/webp"; data: string }[];
    try {
      images = await Promise.all(files.map(async ({ file }) => {
        const { file: c } = await compressImage(file, 1024, 0.8);
        return { mediaType: (["image/webp", "image/jpeg", "image/png"].includes(c.type) ? c.type : "image/jpeg") as "image/webp", data: await toBase64(c) };
      }));
    } catch (e) { toast((e as Error).message || "Une photo n'a pas pu être lue.", "error", 5000); return; }
    const r = await ai.run({ notes: [notes, context.description ? `Description actuelle : ${context.description}` : ""].filter(Boolean).join("\n"),
      title: context.title, price: Number(context.price) || undefined, images });
    if (r) { onResult(r, files.map((f) => f.file)); setOpen(false); }
  }

  return (
    <section className="ai-surface p-5">
      <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[linear-gradient(135deg,var(--color-orange-strong),#f59e0b)] text-white"><Icon name="sparkles" size={20} /></span>
        <span className="flex-1"><b className="block">Remplir avec Shoppy AI</b><span className="text-sm text-slate">Ajoutez vos photos : Shoppy AI rédige le titre, la description et choisit la catégorie.</span></span>
        <Icon name={open ? "chevron-down" : "chevron-right"} size={18} />
      </button>
      {open && (
        <div className="mt-4 space-y-3">
          {files.length > 0 && <ul className="flex flex-wrap gap-2">{files.map((f, i) => (
            <li key={f.url} className="relative"><img src={f.url} alt={`Photo ${i + 1}`} className="h-20 w-20 rounded-xl object-cover" />
              <button type="button" aria-label={`Retirer la photo ${i + 1}`} onClick={() => setFiles((p) => p.filter((_, j) => j !== i))}
                className="press absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-ink text-white"><Icon name="x" size={14} /></button></li>))}</ul>}
          {files.length < MAX && <div className="flex flex-wrap gap-2">
            <label className="btn btn-secondary press cursor-pointer"><Icon name="image" size={18} /> Galerie
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} /></label>
            <label className="btn btn-secondary press cursor-pointer"><Icon name="upload" size={18} /> Appareil photo
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} /></label>
          </div>}
          <textarea className="field min-h-16" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)}
            placeholder="Facultatif : ce que vous savez (marque, taille, état, livraison…)" aria-label="Informations sur le produit" />
          <button type="button" className="btn btn-primary press" disabled={ai.loading || (!files.length && !notes.trim() && !context.title.trim())} onClick={() => void run()}>
            {ai.loading ? "Shoppy AI rédige…" : "Remplir la fiche"}</button>
          {ai.loading && <Thinking />}<AiError message={ai.error} /><UsageLine usage={ai.usage} cached={ai.cached} id={ai.id} />
        </div>
      )}
    </section>
  );
}
