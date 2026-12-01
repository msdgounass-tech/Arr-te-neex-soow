import "server-only";
import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { isSupabaseConfigured } from "@/lib/env";

// Limitation des requêtes en deux couches :
// 1. mémoire de l'instance (réponse immédiate, mais remise à zéro à chaque redémarrage du serveur) ;
// 2. base de données (fonction rate_check, persistante et partagée entre toutes les instances).
// Les limites sont définies dans la base (migration 17) ; ce tableau n'en est qu'une copie pour la couche mémoire.
export type RateScope = "photo" | "ask" | "ticket" | "guest_order" | "order_lookup";
const LIMITS: Record<RateScope, [max: number, windowMs: number]> = {
  photo: [5, 10 * 60_000], ask: [6, 10 * 60_000], ticket: [5, 3_600_000], guest_order: [5, 3_600_000], order_lookup: [20, 3_600_000],
};

const hits = new Map<string, number[]>();
function memoryAllow(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) { hits.set(key, list); return false; }
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return true;
}

/** Adresse IP du visiteur (Vercel remplace x-forwarded-for : la valeur n'est pas modifiable par le client). */
export function clientIp(h: Headers): string {
  return h.get("x-real-ip")?.trim() || (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnu";
}

/**
 * Empreinte non réversible du visiteur : HMAC de l'IP avec un secret serveur.
 * Sans le secret, impossible de calculer l'empreinte d'un autre visiteur pour épuiser son quota.
 * Définir RATE_LIMIT_SECRET sur Vercel ; à défaut, une autre variable secrète du serveur est utilisée.
 */
export function fingerprint(ip: string): string {
  const secret = process.env.RATE_LIMIT_SECRET || process.env.ANTHROPIC_API_KEY || "shoppy-local";
  return createHmac("sha256", secret).update(ip).digest("hex").slice(0, 32);
}

/** true si l'action est autorisée pour ce visiteur. Si la base est injoignable, la couche mémoire décide seule. */
export async function rateLimit(scope: RateScope, ip: string): Promise<boolean> {
  const [max, windowMs] = LIMITS[scope];
  const fp = fingerprint(ip);
  if (!memoryAllow(`${scope}:${fp}`, max, windowMs)) return false;
  if (!isSupabaseConfigured) return true;
  // Appel avec la clé serveur : rate_check est refusé à tout autre appelant (migration 30).
  const key = process.env.GUEST_ORDER_KEY;
  const sb = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, { auth: { persistSession: false }, ...(key ? { global: { headers: { "x-shoppy-guest-key": key } } } : {}) });
  const { data, error } = await sb.rpc("rate_check", { p_scope: scope, p_subject: fp });
  return error ? true : data !== false;
}
