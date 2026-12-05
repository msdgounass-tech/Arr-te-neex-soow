"use client";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, useEffect, useId } from "react";
import { Icon } from "@/components/ui/Icon";
import { compressImage } from "@/lib/compress";
import { toast } from "@/components/ui/toast";
import { saveSearch } from "@/lib/search-history";

async function toBase64(file: File) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Bouton « recherche par photo » : la photo devient une requête (Shoppy AI), puis la recherche normale s'applique. */
export function PhotoSearchButton({ className = "", size = 20, onBusy }: { className?: string; size?: number; onBusy?: (b: boolean) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (b: boolean) => { setBusy(b); onBusy?.(b); };
  async function byPhoto(f: File | undefined) {
    if (!f) return;
    set(true);
    try {
      let c: File;
      try { c = (await compressImage(f, 768, 0.8)).file; }
      catch {
        if (["image/jpeg", "image/png", "image/webp"].includes(f.type) && f.size < 1_000_000) c = f;
        else { toast("Ce format de photo n'est pas pris en charge. Prenez une capture d'écran du produit ou choisissez une photo JPEG.", "error", 6000); return; }
      }
      const mediaType = (["image/webp", "image/jpeg", "image/png"].includes(c.type) ? c.type : "image/jpeg") as "image/jpeg";
      const r = await fetch("/api/ai/photo-search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mediaType, data: await toBase64(c) }) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok || !json.query) { toast(json.error ?? "Recherche par photo impossible.", "error", 5000); return; }
      saveSearch(json.query);
      router.push(`/explorer?q=${encodeURIComponent(json.query)}&photo=${encodeURIComponent(json.label ?? "")}`);
    } catch { toast("Recherche par photo impossible. Vérifiez votre connexion.", "error"); }
    finally { set(false); if (file.current) file.current.value = ""; }
  }
  return (
    <label className={`press grid cursor-pointer place-items-center rounded-full text-slate hover:bg-mist hover:text-ink ${busy ? "animate-pulse" : ""} ${className}`}
      aria-label="Rechercher avec une photo" title="Rechercher avec une photo">
      <Icon name="image" size={size} />
      <input ref={file} type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => void byPhoto(e.target.files?.[0])} />
    </label>
  );
}

/** Recherche texte (?q=…) ou par photo. */
export function HeaderSearch({ large = false, placeholder = "Rechercher un produit, une boutique…" }: { large?: boolean; placeholder?: string }) {
  const router = useRouter();
  // Terme courant lu dans le navigateur (sans useSearchParams, qui obligeait à une zone d'attente Suspense
  // dont le remplacement tardif provoquait l'erreur d'hydratation React #418).
  const pathname = usePathname();
  const [q, setQ] = useState("");
  useEffect(() => { setQ(new URLSearchParams(window.location.search).get("q") ?? ""); }, [pathname]);
  const [busy, setBusy] = useState(false);
  // Identifiant unique : la recherche peut apparaître deux fois sur une page (en-tête et Explorer).
  const fieldId = `search-${useId().replace(/:/g, "")}`;
  return (
    <form role="search" action="/explorer" className="relative w-full"
      onSubmit={(e) => { e.preventDefault(); const t = q.trim(); if (t) saveSearch(t); router.push(`/explorer${t ? `?q=${encodeURIComponent(t)}` : ""}`); }}>
      <label htmlFor={fieldId} className="sr-only">Rechercher</label>
      <Icon name="search" size={large ? 22 : 18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate" />
      <input id={fieldId} name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)}
        placeholder={busy ? "Shoppy AI regarde votre photo…" : placeholder} enterKeyHint="search" autoComplete="off" disabled={busy}
        className={`w-full rounded-full border border-line bg-white text-ink placeholder:text-slate focus:border-transparent focus:outline-2 focus:outline-orange-strong ${large ? "h-14 pl-12 pr-40 text-base shadow-sm" : "h-11 pl-11 pr-12 text-sm"}`} />
      <PhotoSearchButton onBusy={setBusy} size={large ? 22 : 18} className={`absolute top-1/2 -translate-y-1/2 ${large ? "right-[7.25rem] h-11 w-11" : "right-1 h-9 w-9"}`} />
      {large && <button type="submit" className="btn btn-primary press absolute right-1.5 top-1/2 h-11 -translate-y-1/2" disabled={busy}>Chercher</button>}
    </form>
  );
}
