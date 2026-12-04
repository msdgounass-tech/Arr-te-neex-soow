"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Barre de chargement en haut de l'écran pendant une navigation interne (remplace l'écran squelette loading.tsx,
 * dont le remplacement tardif provoquait l'erreur d'hydratation React #418). Apparaît au toucher d'un lien,
 * disparaît dès que la nouvelle page est affichée (12 s au plus).
 */
export function NavProgress() {
  const pathname = usePathname(); const search = useSearchParams();
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(false); }, [pathname, search]);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      setOn(true);
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, []);
  useEffect(() => { if (!on) return; const t = setTimeout(() => setOn(false), 12000); return () => clearTimeout(t); }, [on]);
  return <div aria-hidden="true" className={`nav-progress ${on ? "is-on" : ""}`} />;
}
