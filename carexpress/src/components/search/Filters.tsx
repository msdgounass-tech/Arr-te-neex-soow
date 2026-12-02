"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { fromLocalInput } from "@/lib/format";

type City = { slug: string; name: string; zones: { id: number; name: string }[] };
const CATS = ["citadine", "berline", "suv", "4x4", "luxe", "minibus", "utilitaire"];

/** Filtres de la page de résultats : l'état vit dans l'URL (partageable, compatible retour arrière). */
export function Filters({ cities }: { cities: City[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [denied, setDenied] = useState(false);
  const get = (k: string) => sp.get(k) ?? "";
  const [f, setF] = useState(() => ({
    city: get("city"), zone: get("zone"), start: get("start").slice(0, 16), end: get("end").slice(0, 16), category: get("category"),
    mode: get("mode") || "any", minPrice: get("minPrice"), maxPrice: get("maxPrice"), transmission: get("transmission"),
    seats: get("seats"), delivery: get("delivery") === "1", available: get("available") === "1", q: get("q"),
    lat: get("lat"), lng: get("lng"), radius: get("radius") || "30",
  }));
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));
  const zones = cities.find((c) => c.slug === f.city)?.zones ?? [];

  function apply(next = f) {
    const q = new URLSearchParams();
    const put = (k: string, v: string | boolean | null | undefined) => { if (v !== "" && v !== false && v != null) q.set(k, v === true ? "1" : String(v)); };
    if (next.lat && next.lng) { put("lat", next.lat); put("lng", next.lng); put("radius", next.radius); }
    else { put("city", next.city); put("zone", next.zone); }
    put("start", fromLocalInput(next.start)); put("end", fromLocalInput(next.end));
    put("category", next.category); if (next.mode !== "any") put("mode", next.mode);
    put("minPrice", next.minPrice); put("maxPrice", next.maxPrice); put("transmission", next.transmission);
    put("seats", next.seats); put("delivery", next.delivery); put("available", next.available); put("q", next.q.trim());
    const sort = sp.get("sort"); if (sort) q.set("sort", sort);
    setOpen(false);
    router.push(`/voitures?${q.toString()}`);
  }

  function locate() {
    if (!("geolocation" in navigator)) return setDenied(true);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setLocating(false); setDenied(false); const n = { ...f, lat: p.coords.latitude.toFixed(4), lng: p.coords.longitude.toFixed(4), city: "", zone: "" }; setF(n); },
      () => { setLocating(false); setDenied(true); },
      { timeout: 10000, maximumAge: 300000 },
    );
  }

  const body = (
    <div className="grid gap-5">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="field-label !mb-0">{t("search.city")}</span>
          <button type="button" onClick={locate} className="flex items-center gap-1 text-xs font-bold text-brand-600"><Icon name="locate" size={14} /> {locating ? t("home.locating") : t("home.aroundMe")}</button>
        </div>
        {f.lat ? (
          <div className="rounded-xl border-[1.5px] border-brand/50 bg-brand-50 p-3">
            <div className="flex items-center justify-between text-sm font-bold text-ink">
              <span className="flex items-center gap-1.5"><Icon name="locate" size={16} className="text-brand" /> {t("home.locationOk")}</span>
              <button type="button" onClick={() => setF({ ...f, lat: "", lng: "" })} aria-label={t("common.reset")}><Icon name="x" size={16} /></button>
            </div>
            <label className="mt-3 block text-xs font-bold text-muted">{t("search.radius")} : {f.radius} km</label>
            <input type="range" min={5} max={150} step={5} value={f.radius} onChange={(e) => set("radius", e.target.value)} className="w-full accent-[#FF5A1F]" />
          </div>
        ) : (
          <>
            <select className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value, zone: "" })}>
              <option value="">{t("search.anyCity")}</option>
              {cities.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
            {zones.length > 0 && (
              <select className="input mt-2" value={f.zone} onChange={(e) => set("zone", e.target.value)} aria-label={t("search.zone")}>
                <option value="">{t("search.anyZone")}</option>
                {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </select>
            )}
          </>
        )}
        {denied && <p className="field-error">{t("home.locationDenied")}</p>}
      </div>
      <div className="grid grid-cols-1 gap-3">
        <label><span className="field-label">{t("home.searchStart")}</span><input type="datetime-local" className="input" value={f.start} onChange={(e) => set("start", e.target.value)} /></label>
        <label><span className="field-label">{t("home.searchEnd")}</span><input type="datetime-local" className="input" min={f.start || undefined} value={f.end} onChange={(e) => set("end", e.target.value)} /></label>
        {!f.start && <p className="field-hint -mt-1">{t("search.datesHint")}</p>}
      </div>
      <div>
        <span className="field-label">{t("search.mode")}</span>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface p-1">
          {[["any", t("common.all")], ["driver", t("search.withDriverShort")], ["self", t("search.selfDriveShort")]].map(([v, l]) => (
            <button key={v} type="button" onClick={() => set("mode", v)} className={clsx("rounded-lg px-2 py-2 text-xs font-bold transition", f.mode === v ? "bg-white text-ink shadow-card" : "text-muted hover:text-ink")}>{l}</button>
          ))}
        </div>
      </div>
      <div>
        <span className="field-label">{t("search.category")}</span>
        <div className="flex flex-wrap gap-1.5">
          {CATS.map((c) => (
            <button key={c} type="button" onClick={() => set("category", f.category === c ? "" : c)} aria-pressed={f.category === c}
              className={clsx("chip border text-[0.78rem] transition", f.category === c ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:border-ink/40")}>
              {t(`enums.categoryOne.${c}`)}
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="field-label">{t("search.budget")} (FCFA)</span>
        <div className="grid grid-cols-2 gap-2">
          <input inputMode="numeric" className="input" placeholder={t("search.minPrice")} value={f.minPrice} onChange={(e) => set("minPrice", e.target.value.replace(/\D/g, ""))} />
          <input inputMode="numeric" className="input" placeholder={t("search.maxPrice")} value={f.maxPrice} onChange={(e) => set("maxPrice", e.target.value.replace(/\D/g, ""))} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label><span className="field-label">{t("search.transmission")}</span>
          <select className="input" value={f.transmission} onChange={(e) => set("transmission", e.target.value)}>
            <option value="">{t("common.any")}</option><option value="automatic">{t("enums.transmission.automatic")}</option><option value="manual">{t("enums.transmission.manual")}</option>
          </select>
        </label>
        <label><span className="field-label">{t("search.seats")}</span>
          <select className="input" value={f.seats} onChange={(e) => set("seats", e.target.value)}>
            <option value="">{t("common.any")}</option>{[2, 4, 5, 7, 9, 15].map((n) => <option key={n} value={n}>{n}+</option>)}
          </select>
        </label>
      </div>
      <label><span className="field-label">{t("search.keyword")}</span><input className="input" placeholder={t("search.keywordPh")} value={f.q} onChange={(e) => set("q", e.target.value)} /></label>
      <div className="grid gap-2.5">
        {(["delivery", "available"] as const).map((k) => (
          <label key={k} className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
            <input type="checkbox" className="h-4 w-4 accent-[#FF5A1F]" checked={f[k]} onChange={(e) => set(k, e.target.checked)} /> {t(`search.${k}`)}
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary flex-1" onClick={() => apply()}>{t("search.showResults")}</button>
        <button type="button" className="btn btn-outline" onClick={() => router.push("/voitures")}>{t("common.reset")}</button>
      </div>
    </div>
  );

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-outline w-full lg:hidden"><Icon name="filter" size={18} /> {t("common.filters")}</button>
      <aside className="hidden lg:block"><div className="card card-pad sticky top-24">{body}</div></aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button className="absolute inset-0 bg-ink/40" aria-label={t("common.close")} onClick={() => setOpen(false)} />
          <div className="animate-rise absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-[28px] bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <p className="font-display text-lg font-bold text-ink">{t("common.filters")}</p>
              <button className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface" onClick={() => setOpen(false)} aria-label={t("common.close")}><Icon name="x" /></button>
            </div>
            {body}
          </div>
        </div>
      )}
    </>
  );
}

export function SortSelect({ value }: { value: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const sp = useSearchParams();
  const near = !!sp.get("lat");
  const opts = ["recommended", "price_asc", "price_desc", "rating", "newest", ...(near ? ["distance"] : [])];
  const label: Record<string, string> = {
    recommended: "sortRecommended", price_asc: "sortPriceAsc", price_desc: "sortPriceDesc", rating: "sortRating", newest: "sortNewest", distance: "sortDistance",
  };
  return (
    <label className="flex items-center gap-2 text-sm font-semibold text-muted">
      <span className="hidden sm:inline">{t("common.sortBy")}</span>
      <select className="input !min-h-[40px] !w-auto !rounded-full !py-1.5 text-sm font-bold" value={value}
        onChange={(e) => { const q = new URLSearchParams(sp.toString()); q.set("sort", e.target.value); q.delete("page"); router.push(`/voitures?${q.toString()}`); }}>
        {opts.map((o) => <option key={o} value={o}>{t(`search.${label[o]}`)}</option>)}
      </select>
    </label>
  );
}
