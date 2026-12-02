"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { fromLocalInput } from "@/lib/format";

export type CityOption = { slug: string; name: string; region: string };
const CATS = ["citadine", "berline", "suv", "4x4", "luxe", "minibus", "utilitaire"];

/** Barre de recherche rapide : ville ou GPS, dates et heures, catégorie, formule, budget, disponibilité. */
export function SearchBar({ cities, variant = "hero" }: { cities: CityOption[]; variant?: "hero" | "compact" }) {
  const { t } = useI18n();
  const router = useRouter();
  const [city, setCity] = useState("");
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const [geoState, setGeoState] = useState<"idle" | "loading" | "denied" | "ok">("idle");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [category, setCategory] = useState("");
  const [mode, setMode] = useState("any");
  const [budget, setBudget] = useState("");
  const [available, setAvailable] = useState(false);
  const [more, setMore] = useState(false);

  function locate() {
    if (!("geolocation" in navigator)) return setGeoState("denied");
    setGeoState("loading");
    // La position n'est demandée qu'après un geste explicite de l'utilisateur.
    navigator.geolocation.getCurrentPosition(
      (p) => { setGeo({ lat: +p.coords.latitude.toFixed(4), lng: +p.coords.longitude.toFixed(4) }); setCity(""); setGeoState("ok"); },
      () => setGeoState("denied"),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = new URLSearchParams();
    if (geo) { q.set("lat", String(geo.lat)); q.set("lng", String(geo.lng)); q.set("sort", "distance"); }
    else if (city) q.set("city", city);
    const s = fromLocalInput(start), en = fromLocalInput(end);
    if (s) q.set("start", s);
    if (en) q.set("end", en);
    if (category) q.set("category", category);
    if (mode !== "any") q.set("mode", mode);
    if (budget) q.set("maxPrice", budget);
    if (available) q.set("available", "1");
    router.push(`/voitures?${q.toString()}`);
  }

  const minStart = new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 16);

  return (
    <form onSubmit={submit} className={clsx("rounded-[26px] border border-line bg-white p-2.5 shadow-lift", variant === "compact" && "shadow-card")} role="search">
      <div className="grid gap-2 md:grid-cols-[1.25fr_1fr_1fr_auto]">
        <div className="rounded-2xl px-3.5 py-2.5 transition hover:bg-surface">
          <label htmlFor="sb-city" className="flex items-center justify-between text-[0.7rem] font-extrabold uppercase tracking-wider text-muted">
            {t("home.searchWhere")}
            <button type="button" onClick={locate} className="flex items-center gap-1 normal-case tracking-normal text-brand-600 hover:text-brand-700">
              <Icon name="locate" size={14} /> {geoState === "loading" ? t("home.locating") : t("home.aroundMe")}
            </button>
          </label>
          {geo ? (
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[0.95rem] font-bold text-ink"><Icon name="locate" size={16} className="text-brand" /> {t("home.locationOk")}</span>
              <button type="button" className="text-muted hover:text-ink" onClick={() => { setGeo(null); setGeoState("idle"); }} aria-label={t("common.reset")}><Icon name="x" size={16} /></button>
            </div>
          ) : (
            <select id="sb-city" value={city} onChange={(e) => setCity(e.target.value)} className="mt-0.5 w-full cursor-pointer bg-transparent text-[0.95rem] font-bold text-ink outline-none">
              <option value="">{t("search.anyCity")}</option>
              {cities.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          )}
          {geoState === "denied" && <p className="mt-1 text-xs font-semibold text-danger">{t("home.locationDenied")}</p>}
        </div>
        <div className="rounded-2xl px-3.5 py-2.5 transition hover:bg-surface md:border-l md:border-line md:rounded-none">
          <label htmlFor="sb-start" className="text-[0.7rem] font-extrabold uppercase tracking-wider text-muted">{t("home.searchStart")}</label>
          <input id="sb-start" type="datetime-local" min={minStart} value={start} onChange={(e) => { setStart(e.target.value); if (end && e.target.value > end) setEnd(""); }} className="mt-0.5 w-full bg-transparent text-[0.92rem] font-bold text-ink outline-none" />
        </div>
        <div className="rounded-2xl px-3.5 py-2.5 transition hover:bg-surface md:border-l md:border-line md:rounded-none">
          <label htmlFor="sb-end" className="text-[0.7rem] font-extrabold uppercase tracking-wider text-muted">{t("home.searchEnd")}</label>
          <input id="sb-end" type="datetime-local" min={start || minStart} value={end} onChange={(e) => setEnd(e.target.value)} className="mt-0.5 w-full bg-transparent text-[0.92rem] font-bold text-ink outline-none" />
        </div>
        <button type="submit" className="btn btn-primary btn-lg h-full min-h-[56px] rounded-2xl md:px-7">
          <Icon name="search" size={20} /> <span>{t("home.searchButton")}</span>
        </button>
      </div>
      <div className={clsx("grid gap-2 px-1 pt-2 md:grid-cols-4", !more && "hidden md:grid")}>
        <select aria-label={t("home.searchCategory")} value={category} onChange={(e) => setCategory(e.target.value)} className="input !min-h-[42px] !rounded-full !py-2 text-sm font-semibold">
          <option value="">{t("search.anyCategory")}</option>
          {CATS.map((c) => <option key={c} value={c}>{t(`enums.category.${c}`)}</option>)}
        </select>
        <select aria-label={t("home.searchMode")} value={mode} onChange={(e) => setMode(e.target.value)} className="input !min-h-[42px] !rounded-full !py-2 text-sm font-semibold">
          <option value="any">{t("search.modeAny")}</option>
          <option value="driver">{t("search.modeDriver")}</option>
          <option value="self">{t("search.modeSelf")}</option>
        </select>
        <select aria-label={t("home.searchBudget")} value={budget} onChange={(e) => setBudget(e.target.value)} className="input !min-h-[42px] !rounded-full !py-2 text-sm font-semibold">
          <option value="">{t("home.searchBudget")}</option>
          {[25000, 35000, 50000, 75000, 100000, 150000, 250000].map((b) => <option key={b} value={b}>≤ {b.toLocaleString("fr-FR").replace(/ /g, " ")} FCFA</option>)}
        </select>
        <label className="flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-full border-[1.5px] border-line px-4 text-sm font-semibold text-ink hover:border-[#d6d6db]">
          <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} className="h-4 w-4 accent-[#FF5A1F]" />
          {t("home.searchAvailable")}
        </label>
      </div>
      <button type="button" onClick={() => setMore((m) => !m)} className="mt-1 flex w-full items-center justify-center gap-1 py-1.5 text-xs font-bold text-muted md:hidden">
        <Icon name="filter" size={14} /> {t("common.filters")} <Icon name="chevronDown" size={14} className={clsx("transition", more && "rotate-180")} />
      </button>
    </form>
  );
}
