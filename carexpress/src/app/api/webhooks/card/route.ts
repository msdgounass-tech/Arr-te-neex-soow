import { NextResponse } from "next/server";
import { verifyPaydunyaHash } from "@/server/payments/providers";
import { reconcilePayment } from "@/server/payments/reconcile";
import { logWebhook, releaseWebhook, setWebhookResult } from "@/server/services/bookings";
import { db } from "@/server/db";

export const runtime = "nodejs";

/**
 * IPN PayDunya (cartes Visa / Mastercard). Le corps est en application/x-www-form-urlencoded :
 * data[hash], data[invoice][token], data[status], data[custom_data][payment_id]…
 * Vérification : hash = SHA-512(clé principale), puis RELECTURE de la facture via l'API « confirm ».
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const form = new URLSearchParams(raw);
  const hash = form.get("data[hash]");
  const token = form.get("data[invoice][token]") || "";
  const status = form.get("data[status]") || "";
  const payload = Object.fromEntries([...form.entries()].filter(([k]) => k !== "data[hash]"));
  const eventKey = `${token}:${status}`;
  if (!verifyPaydunyaHash(hash)) {
    await logWebhook("card", `invalid:${eventKey}:${Date.now()}`, false, payload, "invalid_hash");
    return NextResponse.json({ error: "invalid_hash" }, { status: 401 });
  }
  if (!(await logWebhook("card", eventKey, true, payload))) return NextResponse.json({ ok: true, duplicate: true });
  const [p] = await db()`select id from cx.payments where provider = 'card' and provider_ref = ${token}`;
  if (!p) {
    await setWebhookResult("card", eventKey, "ignored:unknown_token");
    return NextResponse.json({ ok: true });
  }
  try {
    const result = await reconcilePayment(p.id);
    await setWebhookResult("card", eventKey, result);
    return NextResponse.json({ ok: true });
  } catch (e) {
    // Erreur temporaire (prestataire injoignable…) : on libère la clé pour que la notification renvoyée soit retraitée.
    await releaseWebhook("card", eventKey, (e as Error).message);
    return NextResponse.json({ error: "temporary" }, { status: 500 });
  }
}
