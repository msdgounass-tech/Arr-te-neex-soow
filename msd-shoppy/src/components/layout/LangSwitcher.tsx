"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { LANGS, type Lang } from "@/lib/i18n";

/** Choix de la langue (compte, paramètres et pied de page), mémorisé dans un cookie. */
export function LangSwitcher({ lang, up = false }: { lang: Lang; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("click", close); return () => document.removeEventListener("click", close);
  }, [open]);
  const set = (l: string) => { document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=lax`; window.location.reload(); };
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`${lang.toUpperCase()} : choisir la langue`} onClick={() => setOpen(!open)}
        className="press flex h-10 items-center gap-1 rounded-full border border-line px-3 text-sm font-semibold hover:bg-mist">
        <Icon name="globe" size={16} />{lang.toUpperCase()}<Icon name="chevron-down" size={14} />
      </button>
      {open && (
        <ul role="menu" className={`absolute right-0 ${up ? "bottom-12" : "top-12"} z-50 w-44 overflow-hidden rounded-2xl border border-line bg-white py-1 shadow-lg`}>
          {LANGS.map(({ code, label }) => (
            <li key={code}><button type="button" role="menuitemradio" aria-checked={lang === code} onClick={() => set(code)}
              className={`flex min-h-11 w-full items-center justify-between px-4 text-left text-sm hover:bg-mist ${lang === code ? "font-semibold text-orange-text" : ""}`}>
              {label}{lang === code && <Icon name="check" size={16} />}</button></li>))}
        </ul>
      )}
    </div>
  );
}
