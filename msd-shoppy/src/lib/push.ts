import "server-only";
import webpush from "web-push";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

// Notifications du téléphone (Web Push). La base ne livre les appareils qu'au serveur du site (clé PUSH_KEY),
// les messages ne partent qu'à ceux qui ont activé les notifications sur leur appareil.

export const pushConfigured = () => Boolean(process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.PUSH_KEY);

export function pushKeyOk(given: string | null) {
  const k = process.env.PUSH_KEY;
  if (!k || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(k);
  return a.length === b.length && timingSafeEqual(a, b);
}

type Target = { broadcast_id: string; endpoint: string; p256dh: string; auth: string; title: string; body: string; href: string };

/** Envoie les messages en attente vers les téléphones. Renvoie le nombre de notifications envoyées. */
export async function flushPush(): Promise<number> {
  if (!pushConfigured()) return 0;
  webpush.setVapidDetails(`${process.env.NEXT_PUBLIC_SITE_URL || "https://shoppy-by-msd.vercel.app"}/aide`,
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const sb = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { "x-shoppy-push-key": process.env.PUSH_KEY! } } });
  let total = 0;
  for (let round = 0; round < 5; round++) {
    const { data, error } = await sb.rpc("push_claim");
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Target[];
    if (!rows.length) break;
    let sent = 0;
    const gone: string[] = [];
    for (let i = 0; i < rows.length; i += 20) {
      await Promise.all(rows.slice(i, i + 20).map(async (r) => {
        try {
          await webpush.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
            JSON.stringify({ title: r.title, body: r.body, url: r.href }), { TTL: 60 * 60 * 24, urgency: "normal" });
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) gone.push(r.endpoint);
        }
      }));
    }
    await sb.rpc("push_report", { p_broadcast: rows[0].broadcast_id, p_sent: sent, p_gone: gone });
    total += sent;
  }
  return total;
}
