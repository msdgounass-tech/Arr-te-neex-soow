"use client";
import { supabaseLazy } from "@/lib/supabase/lazy";
import { isSupabaseConfigured } from "@/lib/env";
import type { EventType } from "@/lib/types";

/** Origine de la visite (lien partagé ?src=whatsapp|facebook|instagram|tiktok, ou utm_source), mémorisée pour la session. */
function visitSource(): string | null {
  try {
    const q = new URLSearchParams(window.location.search);
    const raw = (q.get("src") || q.get("utm_source") || "").toLowerCase();
    const known = ["whatsapp", "facebook", "instagram", "tiktok"].find((k) => raw.startsWith(k) || (k === "facebook" && raw === "fb") || (k === "whatsapp" && raw === "wa"));
    if (known || raw) sessionStorage.setItem("msd-src", known ?? "autre");
    const campaign = (q.get("campagne") || q.get("utm_campaign") || "").trim().slice(0, 60);
    if (campaign) sessionStorage.setItem("msd-campaign", campaign);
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
  void supabaseLazy().then((sb) => sb.rpc("track_event", { p_shop: shopId, p_type: type, p_product: productId ?? null, p_source: visitSource(), p_visitor: visitorId() }));
}

/** Origine et campagne de la visite en cours, transmises avec la commande (mesure des campagnes qui vendent). */
export function visitAttribution(): { source: string | null; campaign: string | null } {
  try { visitSource(); return { source: sessionStorage.getItem("msd-src"), campaign: sessionStorage.getItem("msd-campaign") }; }
  catch { return { source: null, campaign: null }; }
}
