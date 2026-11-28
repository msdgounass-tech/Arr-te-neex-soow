"use client";
import { supabaseBrowser } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import type { EventType } from "@/lib/types";

/** Origine de la visite (lien partagé ?src=whatsapp|facebook|instagram|tiktok, ou utm_source), mémorisée pour la session. */
function visitSource(): string | null {
  try {
    const q = new URLSearchParams(window.location.search);
    const raw = (q.get("src") || q.get("utm_source") || "").toLowerCase();
    const known = ["whatsapp", "facebook", "instagram", "tiktok"].find((k) => raw.startsWith(k) || (k === "facebook" && raw === "fb") || (k === "whatsapp" && raw === "wa"));
    if (known || raw) sessionStorage.setItem("msd-src", known ?? "autre");
    return sessionStorage.getItem("msd-src");
  } catch { return null; }
}

/** Identifiant aléatoire du navigateur (aucune donnée personnelle) : permet à la base d'ignorer les répétitions. */
function visitorId(): string | null {
  try {
    let v = localStorage.getItem("msd-vid");
    if (!v) { v = crypto.randomUUID(); localStorage.setItem("msd-vid", v); }
    return v;
  } catch { return null; }
}

/** Enregistre une interaction réelle (au plus une fois par session pour les consultations). */
export function track(shopId: string, type: EventType, productId?: string) {
  if (!isSupabaseConfigured) return;
  if (type === "shop_view" || type === "product_view") {
    const key = `msd-seen:${type}:${productId ?? shopId}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch { /* navigation privée */ }
  }
  void supabaseBrowser().rpc("track_event", { p_shop: shopId, p_type: type, p_product: productId ?? null, p_source: visitSource(), p_visitor: visitorId() });
}
