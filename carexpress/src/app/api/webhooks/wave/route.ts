import { NextResponse } from "next/server";
import { verifyWaveSignature } from "@/server/payments/providers";
import { reconcilePayment } from "@/server/payments/reconcile";
import { logWebhook, releaseWebhook, setWebhookResult } from "@/server/services/bookings";

export const runtime = "nodejs";

/**
 * Webhook Wave (Checkout API). Sécurité :
 *  1. signature HMAC « Wave-Signature » vérifiée sur le corps brut (fenêtre de 5 min) ;
 *  2. idempotence par identifiant d'événement ;
 *  3. l'état est RELU auprès de l'API Wave avant tout enregistrement (aucune confiance dans le corps seul).
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const valid = verifyWaveSignature(raw, req.headers.get("wave-signature"));
  let body: { id?: string; type?: string; data?: { id?: string; client_reference?: string } } = {};
  try { body = JSON.parse(raw); } catch { /* corps invalide */ }
  const eventKey = body.id || `nokey:${Date.now()}`;
  if (!valid) {
    await logWebhook("wave", `invalid:${eventKey}:${Date.now()}`, false, body, "invalid_signature");
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }
  const fresh = await logWebhook("wave", eventKey, true, body);
  if (!fresh) return NextResponse.json({ ok: true, duplicate: true });
  const paymentId = body.data?.client_reference;
  if (!paymentId || !/^[0-9a-f-]{36}$/i.test(paymentId)) {
    await setWebhookResult("wave", eventKey, "ignored:no_reference");
    return NextResponse.json({ ok: true });
  }
  try {
    const result = await reconcilePayment(paymentId);
    await setWebhookResult("wave", eventKey, result);
    return NextResponse.json({ ok: true });
  } catch (e) {
    // Erreur temporaire (prestataire injoignable…) : on libère la clé pour que la notification renvoyée soit retraitée.
    await releaseWebhook("wave", eventKey, (e as Error).message);
    return NextResponse.json({ error: "temporary" }, { status: 500 });
  }
}
