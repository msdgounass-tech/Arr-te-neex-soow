"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";

// Retouche de photo produit dans le navigateur (aucun service externe, aucun coût) :
// cadrage carré (glisser + zoom), rotation, amélioration automatique, fond blanc, inscription sur l'image.

const S = 1200; // taille de sortie (carré)
const tog = (on: boolean) => `press rounded-full px-3 py-1.5 text-sm font-semibold ${on ? "bg-white text-ink" : "bg-white/15 text-white"}`;
export interface EditorHints { caption?: string; focus?: { x: number; y: number } | null }
type Params = { zoom: number; panX: number; panY: number; rot: 0 | 90 | 180 | 270; auto: boolean; light: number; mode: "crop" | "contain";
  caption: string; captionPos: "bottom" | "top" };

function fit(img: ImageBitmap, p: Params) {
  const rotated = p.rot === 90 || p.rot === 270;
  const w = rotated ? img.height : img.width, h = rotated ? img.width : img.height;
  const base = p.mode === "crop" ? S / Math.min(w, h) : (S * 0.9) / Math.max(w, h);
  return { w, h, scale: base * p.zoom };
}

function clampPan(img: ImageBitmap, p: Params) {
  if (p.mode !== "crop") return p;
  const { w, h, scale } = fit(img, p);
  const mx = Math.max(0, (w * scale - S) / 2), my = Math.max(0, (h * scale - S) / 2);
  return { ...p, panX: Math.max(-mx, Math.min(mx, p.panX)), panY: Math.max(-my, Math.min(my, p.panY)) };
}

function draw(ctx: CanvasRenderingContext2D, img: ImageBitmap, p: Params) {
  const { scale } = fit(img, p);
  ctx.save();
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, S, S);
  ctx.filter = `brightness(${1 + p.light / 100 + (p.auto ? 0.05 : 0)}) contrast(${p.auto ? 1.1 : 1}) saturate(${p.auto ? 1.12 : 1})`;
  ctx.translate(S / 2 + p.panX, S / 2 + p.panY);
  ctx.rotate((p.rot * Math.PI) / 180);
  ctx.drawImage(img, (-img.width * scale) / 2, (-img.height * scale) / 2, img.width * scale, img.height * scale);
  ctx.restore();
  const text = p.caption.trim();
  if (text) {
    ctx.save();
    let size = 72; ctx.font = `800 ${size}px system-ui, sans-serif`;
    while (ctx.measureText(text).width > S - 160 && size > 32) { size -= 4; ctx.font = `800 ${size}px system-ui, sans-serif`; }
    const tw = ctx.measureText(text).width, bh = size + 48, bw = tw + 80;
    const x = (S - bw) / 2, y = p.captionPos === "bottom" ? S - bh - 48 : 48;
    ctx.fillStyle = "#C9480B"; ctx.beginPath(); ctx.roundRect(x, y, bw, bh, bh / 2); ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, S / 2, y + bh / 2 + 2);
    ctx.restore();
  }
}

/** Retouche une file de photos l'une après l'autre ; renvoie les fichiers retouchés (ou d'origine si « Garder telle quelle »). */
export function PhotoEditor({ files, hints, onDone, onCancel }: { files: File[]; hints?: EditorHints; onDone: (out: File[]) => void; onCancel: () => void }) {
  const [index, setIndex] = useState(0);
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [p, setP] = useState<Params>({ zoom: 1, panX: 0, panY: 0, rot: 0, auto: true, light: 0, mode: "crop", caption: "", captionPos: "bottom" });
  const [out, setOut] = useState<File[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    let alive = true;
    createImageBitmap(files[index], { imageOrientation: "from-image" }).then((bm) => {
      if (!alive) return;
      setImg(bm);
      // Centre automatiquement sur le produit si Shoppy AI a indiqué sa position (photo principale uniquement).
      const f = index === 0 ? hints?.focus : null;
      const base: Params = { zoom: 1, panX: 0, panY: 0, rot: 0, auto: true, light: 0, mode: "crop", caption: index === 0 ? hints?.caption ?? "" : "", captionPos: "bottom" };
      if (f) { const { scale } = fit(bm, base); base.panX = (0.5 - f.x / 100) * bm.width * scale; base.panY = (0.5 - f.y / 100) * bm.height * scale; }
      setP(clampPan(bm, base));
    });
    return () => { alive = false; };
  }, [files, index, hints]);

  useEffect(() => { const c = canvas.current?.getContext("2d"); if (c && img) draw(c, img, p); }, [img, p]);
  const upd = (patch: Partial<Params>) => img && setP((cur) => clampPan(img, { ...cur, ...patch }));

  async function next(keep: boolean) {
    let file = files[index];
    if (!keep && canvas.current) {
      const blob = await new Promise<Blob | null>((r) => canvas.current!.toBlob(r, "image/jpeg", 0.9));
      if (blob) file = new File([blob], file.name.replace(/\.\w+$/, "") + "-retouche.jpg", { type: "image/jpeg" });
    }
    const all = [...out, file];
    if (index + 1 < files.length) { setOut(all); setIndex(index + 1); } else onDone(all);
  }

  const ratio = () => (canvas.current ? S / canvas.current.getBoundingClientRect().width : 1);
  return (
    <div role="dialog" aria-modal="true" aria-label="Retoucher la photo" className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-ink p-4 text-white">
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="flex items-center justify-between"><b>Retoucher la photo {index + 1} / {files.length}</b>
          <button type="button" aria-label="Fermer" onClick={onCancel} className="press grid h-9 w-9 place-items-center rounded-full bg-white/10"><Icon name="x" size={18} /></button></div>
        <canvas ref={canvas} width={S} height={S} className="aspect-square w-full touch-none rounded-2xl bg-white"
          onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: p.panX, py: p.panY }; }}
          onPointerMove={(e) => { if (drag.current) { const k = ratio(); upd({ panX: drag.current.px + (e.clientX - drag.current.x) * k, panY: drag.current.py + (e.clientY - drag.current.y) * k }); } }}
          onPointerUp={() => { drag.current = null; }} aria-label="Aperçu : glissez pour déplacer le cadrage" />
        <p className="text-center text-xs text-white/70">Glissez la photo pour la cadrer. Format carré, idéal pour la boutique et les réseaux.</p>
        <label className="block text-sm">Zoom<input type="range" min={1} max={3} step={0.01} value={p.zoom} onChange={(e) => upd({ zoom: Number(e.target.value) })} className="w-full accent-[#F26B1D]" /></label>
        <label className="block text-sm">Luminosité<input type="range" min={-30} max={30} step={1} value={p.light} onChange={(e) => upd({ light: Number(e.target.value) })} className="w-full accent-[#F26B1D]" /></label>
        <div className="flex flex-wrap gap-2 text-sm">
          <button type="button" className={tog(p.auto)} aria-pressed={p.auto} onClick={() => upd({ auto: !p.auto })}>Amélioration auto</button>
          <button type="button" className={tog(false)} onClick={() => upd({ rot: (((p.rot + 90) % 360) as Params["rot"]), panX: 0, panY: 0 })}>Pivoter</button>
          <button type="button" className={tog(p.mode === "contain")} aria-pressed={p.mode === "contain"}
            onClick={() => upd({ mode: p.mode === "crop" ? "contain" : "crop", panX: 0, panY: 0, zoom: 1 })}>Photo entière sur fond blanc</button>
        </div>
        <div className="space-y-2 rounded-2xl bg-white/10 p-3">
          <label className="block text-sm">Inscription sur l'image (facultatif)
            <input value={p.caption} maxLength={40} onChange={(e) => upd({ caption: e.target.value })} placeholder="Ex. Livraison 24 h · Neuf"
              className="mt-1 w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-white placeholder:text-white/50" /></label>
          {hints?.caption && index === 0 && p.caption !== hints.caption && <button type="button" className={tog(false)} onClick={() => upd({ caption: hints.caption })}>Proposition Shoppy AI : « {hints.caption} »</button>}
          <div className="flex gap-2 text-sm">{(["bottom", "top"] as const).map((pos) => (
            <button key={pos} type="button" className={tog(p.captionPos === pos)} onClick={() => upd({ captionPos: pos })}>{pos === "bottom" ? "En bas" : "En haut"}</button>))}</div>
          <p className="text-xs text-white/60">N'écrivez que des informations vraies (prix, livraison, état) : elles engagent votre boutique.</p>
        </div>
        <div className="flex gap-2 pb-6">
          <button type="button" className="btn press flex-1 bg-white/10 text-white" onClick={() => void next(true)}>Garder telle quelle</button>
          <button type="button" className="btn btn-primary press flex-1" onClick={() => void next(false)}>{index + 1 < files.length ? "Valider et suivante" : "Valider"}</button>
        </div>
      </div>
    </div>
  );
}
