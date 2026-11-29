"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { PhotoSearchButton } from "@/components/layout/HeaderSearch";
import { clearSearches, clearViews, readSearches, readViews, saveSearch, type RecentView } from "@/lib/search-history";
import { formatPrice } from "@/lib/format";

const BUDGETS: [string, number | null, number | null][] = [
  ["Moins de 5 000 F", null, 5000], ["5 000 – 20 000 F", 5000, 20000], ["20 000 – 50 000 F", 20000, 50000], ["50 000 – 150 000 F", 50000, 150000], ["Plus de 150 000 F", 150000, null],
];

/** Page de recherche : saisie, budget, historique local (recherches et produits vus) et tendances réelles de la plateforme. */
export function SearchHub({ trending }: { trending: string[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [min, setMin] = useState(""); const [max, setMax] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [views, setViews] = useState<RecentView[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setHistory(readSearches()); setViews(readViews()); input.current?.focus(); }, []);
  const go = (term: string) => {
    const p = new URLSearchParams(); const t = term.trim();
    if (t) { p.set("q", t); saveSearch(t); }
    if (min) p.set("min", String(Number(min))); if (max) p.set("max", String(Number(max)));
    router.push(`/explorer${p.size ? `?${p}` : ""}`);
  };
  const chip = "press inline-flex min-h-10 items-center rounded-xl border border-line bg-white px-3.5 text-sm hover:border-ink/30";
  return (
    <div className="space-y-7">
      <form role="search" onSubmit={(e) => { e.preventDefault(); go(q); }} className="relative">
        <Icon name="search" size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate" />
        <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" autoComplete="off" aria-label="Rechercher un produit"
          placeholder={busy ? "Shoppy AI regarde votre photo…" : "Tapez votre recherche ici"} disabled={busy}
          className="h-14 w-full rounded-2xl border border-line bg-white pl-12 pr-14 text-base focus:border-transparent focus:outline-2 focus:outline-orange-strong" />
        <PhotoSearchButton onBusy={setBusy} size={22} className="absolute right-2 top-1/2 h-11 w-11 -translate-y-1/2" />
      </form>

      <section aria-labelledby="budget">
        <h2 id="budget" className="mb-2 text-sm font-semibold text-slate">Votre budget</h2>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
          {BUDGETS.map(([label, a, b]) => { const on = min === (a?.toString() ?? "") && max === (b?.toString() ?? ""); return (
            <button key={label} type="button" aria-pressed={on} onClick={() => { setMin(on ? "" : a?.toString() ?? ""); setMax(on ? "" : b?.toString() ?? ""); }}
              className={`${chip} shrink-0 ${on ? "border-ink bg-ink text-white hover:border-ink" : ""}`}>{label}</button>); })}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="text-xs text-slate">Minimum (F)<input inputMode="numeric" className="field mt-1" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} placeholder="0" /></label>
          <label className="text-xs text-slate">Maximum (F)<input inputMode="numeric" className="field mt-1" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} placeholder="Sans limite" /></label>
        </div>
        {(min || max) && <button type="button" className="btn btn-primary press mt-3 w-full" onClick={() => go(q)}>Voir les produits dans ce budget</button>}
      </section>

      {views.length > 0 && (
        <section aria-labelledby="vus">
          <div className="mb-2 flex items-center justify-between"><h2 id="vus" className="text-sm font-semibold text-slate">Vu récemment</h2>
            <button type="button" className="press min-h-10 px-2 text-sm font-semibold text-orange-text" onClick={() => { clearViews(); setViews([]); }}>Effacer</button></div>
          <ul className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 md:mx-0 md:px-0">{views.map((v) => (
            <li key={v.slug} className="w-32 shrink-0"><Link href={`/p/${v.slug}`} className="press block overflow-hidden rounded-xl border border-line bg-white">
              <span className="relative block aspect-square bg-mist">{v.image && <Image src={v.image} alt="" fill sizes="128px" className="object-cover" />}</span>
              <span className="block truncate px-2 pt-1.5 text-xs">{v.title}</span><b className="block px-2 pb-2 text-sm text-orange-text">{formatPrice(v.price)}</b></Link></li>))}</ul>
        </section>
      )}

      {history.length > 0 && (
        <section aria-labelledby="hist">
          <div className="mb-2 flex items-center justify-between"><h2 id="hist" className="text-sm font-semibold text-slate">Vos recherches</h2>
            <button type="button" className="press min-h-10 px-2 text-sm font-semibold text-orange-text" onClick={() => { clearSearches(); setHistory([]); }}>Effacer l&apos;historique</button></div>
          <ul className="flex flex-wrap gap-2">{history.map((h) => <li key={h}><button type="button" className={chip} onClick={() => go(h)}><Icon name="clock" size={14} className="mr-1.5 text-slate" />{h}</button></li>)}</ul>
        </section>
      )}

      {trending.length > 0 && (
        <section aria-labelledby="tous">
          <h2 id="tous" className="mb-2 text-sm font-semibold text-slate">Tout le monde cherche</h2>
          <ul className="flex flex-wrap gap-2">{trending.map((t) => <li key={t}><button type="button" className={`${chip} capitalize`} onClick={() => go(t)}>{t}</button></li>)}</ul>
        </section>
      )}
    </div>
  );
}
