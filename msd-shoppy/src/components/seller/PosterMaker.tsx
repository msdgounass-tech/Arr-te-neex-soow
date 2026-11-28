"use client";
import { useEffect, useRef, useState } from "react";
import { formatPrice } from "@/lib/format";
import { toast } from "@/components/ui/toast";
import { Icon } from "@/components/ui/Icon";

const W = 1080, H = 1920;
type P = { title: string; price: number; compareAt: number | null; imageUrl: string | null; shopName: string; url: string };

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, lines: number) {
  const words = text.split(/\s+/); const out: string[] = []; let cur = "";
  for (const w of words) { const t = cur ? cur + " " + w : w; if (ctx.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t; }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, "") + "…"; }
  return out;
}

/** Affiche au format statut WhatsApp (1080 × 1920) générée dans le navigateur : photo, prix, boutique, lien. Gratuit, aucun service externe. */
export function PosterMaker(p: P) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [extra, setExtra] = useState("");

  useEffect(() => {
    const c = canvas.current?.getContext("2d"); if (!c) return;
    const render = (img: HTMLImageElement | null) => {
      c.fillStyle = "#FFF4EC"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#F26B1D"; c.fillRect(0, 0, W, 150);
      c.fillStyle = "#fff"; c.font = "800 56px system-ui, sans-serif"; c.textBaseline = "middle"; c.fillText("Shoppy by MSD", 60, 78);
      const top = 210, size = 960;
      c.save(); c.beginPath(); c.roundRect(60, top, size, size, 48); c.clip(); c.fillStyle = "#fff"; c.fillRect(60, top, size, size);
      if (img) { const s = Math.max(size / img.width, size / img.height); c.drawImage(img, 60 + (size - img.width * s) / 2, top + (size - img.height * s) / 2, img.width * s, img.height * s); }
      c.restore();
      if (extra.trim()) {
        c.font = "800 52px system-ui, sans-serif"; const tw = c.measureText(extra.trim()).width + 72;
        c.fillStyle = "#C9480B"; c.beginPath(); c.roundRect(60 + size - tw - 30, top + 30, tw, 96, 48); c.fill();
        c.fillStyle = "#fff"; c.textAlign = "center"; c.fillText(extra.trim(), 60 + size - 30 - tw / 2, top + 80); c.textAlign = "left";
      }
      let y = top + size + 90;
      c.fillStyle = "#1C2230"; c.font = "800 68px system-ui, sans-serif";
      for (const line of wrap(c, p.title, W - 120, 2)) { c.fillText(line, 60, y); y += 84; }
      y += 20; c.fillStyle = "#C9480B"; c.font = "900 110px system-ui, sans-serif"; c.fillText(formatPrice(p.price), 60, y + 30);
      if (p.compareAt && p.compareAt > p.price) {
        const x = 60 + c.measureText(formatPrice(p.price)).width + 40; c.fillStyle = "#5B6372"; c.font = "600 56px system-ui, sans-serif";
        const old = formatPrice(p.compareAt); c.fillText(old, x, y + 40); const ow = c.measureText(old).width; c.fillRect(x, y + 40, ow, 5);
      }
      c.fillStyle = "#1C2230"; c.beginPath(); c.roundRect(60, H - 300, W - 120, 200, 40); c.fill();
      c.fillStyle = "#fff"; c.font = "800 54px system-ui, sans-serif"; c.fillText("Commandez sur Shoppy by MSD", 110, H - 230);
      c.font = "500 40px system-ui, sans-serif"; c.fillStyle = "#FFD2B8"; c.fillText(`${p.shopName} · ${p.url.replace(/^https?:\/\//, "").replace(/\?.*$/, "")}`.slice(0, 48), 110, H - 160);
      setReady(true);
    };
    if (!p.imageUrl) { render(null); return; }
    const img = new Image(); img.crossOrigin = "anonymous"; img.onload = () => render(img); img.onerror = () => render(null); img.src = p.imageUrl;
  }, [p.title, p.price, p.compareAt, p.imageUrl, p.shopName, p.url, extra]);

  async function blob() { return new Promise<Blob | null>((r) => canvas.current!.toBlob(r, "image/jpeg", 0.9)); }
  async function share() {
    const b = await blob(); if (!b) return;
    const file = new File([b], "affiche-shoppy.jpg", { type: "image/jpeg" });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text: `${p.title} — ${formatPrice(p.price)}\n${p.url}` }); } catch { /* annulé */ } }
    else download(b);
  }
  function download(b?: Blob | null) {
    const go = (bb: Blob) => { const a = document.createElement("a"); a.href = URL.createObjectURL(bb); a.download = "affiche-shoppy.jpg"; a.click(); toast("Affiche téléchargée"); };
    if (b) go(b); else void blob().then((bb) => bb && go(bb));
  }

  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-semibold">Affiche pour votre statut WhatsApp</h2>
      <div className="flex flex-col gap-4 sm:flex-row">
        <canvas ref={canvas} width={W} height={H} className="w-40 shrink-0 self-center rounded-xl border border-line sm:self-start" aria-label="Aperçu de l'affiche" />
        <div className="min-w-0 flex-1 space-y-3">
          <label className="block"><span className="label">Bandeau (facultatif)</span>
            <input className="field" maxLength={24} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Ex. Livraison offerte · Nouveau" /></label>
          <p className="hint">N'écrivez que des informations vraies : elles engagent votre boutique.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary press" disabled={!ready} onClick={() => void share()}><Icon name="share" size={18} /> Partager</button>
            <button type="button" className="btn btn-secondary press" disabled={!ready} onClick={() => download()}>Télécharger</button>
          </div>
        </div>
      </div>
    </section>
  );
}
