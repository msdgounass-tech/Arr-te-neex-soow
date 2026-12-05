"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { supabaseLazy } from "@/lib/supabase/lazy";
import { isSupabaseConfigured } from "@/lib/env";

/** Mesure d'audience anonyme (statistiques de l'administration) : une page vue par affichage, une visite par session.
 *  Ni cookie publicitaire ni donnée personnelle : la base ne garde qu'une empreinte hachée. Robots automatisés ignorés. */
export function SiteTracker() {
  const path = usePathname();
  useEffect(() => {
    if (!isSupabaseConfigured || navigator.webdriver || !path || path.startsWith("/admin")) return;
    let isNew = false, src: string | null = null, vid: string | null = null, ref = "";
    try {
      isNew = !sessionStorage.getItem("msd-visit");
      if (isNew) sessionStorage.setItem("msd-visit", "1");
      src = sessionStorage.getItem("msd-src") ?? new URLSearchParams(location.search).get("src");
      vid = localStorage.getItem("msd-vid");
      if (!vid) { vid = crypto.randomUUID(); localStorage.setItem("msd-vid", vid); }
    } catch { /* navigation privée */ }
    if (isNew && document.referrer) {
      try { const h = new URL(document.referrer).hostname; if (h !== location.hostname) ref = h; } catch { /* ignoré */ }
    }
    const w = window.innerWidth;
    const device = w < 768 ? "mobile" : w < 1100 && matchMedia("(pointer: coarse)").matches ? "tablette" : "ordinateur";
    const t = setTimeout(() => {
      void supabaseLazy().then((sb) => sb.rpc("log_visit", { p_path: path, p_ref: ref || null, p_src: src, p_device: device, p_visitor: vid, p_new: isNew }));
    }, 800);
    return () => clearTimeout(t);
  }, [path]);
  return null;
}
