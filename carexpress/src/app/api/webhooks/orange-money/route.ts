import { NextResponse } from "next/server";
import { verifyOrangeToken } from "@/server/payments/providers";
import { logWebhook, recordPaymentResult, setWebhookResult } from "@/server/services/bookings";
import { db } from "@/server/db";

export const runtime = "nodejs";

/**
 * Callback Orange Money (API marchand Sonatel). Authentification par jeton secret partagé
 * (en-tête « X-Callback-Token » ou paramètre « token » de l'URL de callback déclarée chez Sonatel).
 * Le montant reçu doit correspondre exactement au montant attendu (sinon : refus + remboursement à traiter).
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const token = req.headers.get("x-callback-token") || url.searchParams.get("token");
  const raw = await req.text();
  let body: {
    transactionId?: string; status?: string; amount?: { value?: number | string; unit?: string };
    metadata?: { payment_id?: string }; reference?: string;
  } = {};
  try { body = JSON.parse(raw); } catch { /* corps invalide */ }
  const eventKey = `${body.transactionId || "notx"}:${body.status || "nostatus"}`;
  if (!verifyOrangeToken(token)) {
    await logWebhook("orange_money", `invalid:${eventKey}:${Date.now()}`, false, body, "invalid_token");
    return NextResponse.json({ error: "invalid_token" }, { status: 401 });
  }
  if (!(await logWebhook("orange_money", eventKey, true, body))) return NextResponse.json({ ok: true, duplicate: true });
  const paymentId = body.metadata?.payment_id;
  const [p] = paymentId && /^[0-9a-f-]{36}$/i.test(paymentId)
    ? await db()`select id from cx.payments where id = ${paymentId} and provider = 'orange_money'` : [];
  if (!p || !body.transactionId) {
    await setWebhookResult("orange_money", eventKey, "ignored:unknown_payment");
    return NextResponse.json({ ok: true });
  }
  if (body.amount?.unit && body.amount.unit !== "XOF") {
    await setWebhookResult("orange_money", eventKey, "ignored:currency");
    return NextResponse.json({ ok: true });
  }
  const success = String(body.status).toUpperCase() === "SUCCESS";
  const failed = ["FAILED", "CANCELLED", "EXPIRED", "REJECTED"].includes(String(body.status).toUpperCase());
  if (!success && !failed) {
    await setWebhookResult("orange_money", eventKey, "ignored:pending");
    return NextResponse.json({ ok: true });
  }
  const result = await recordPaymentResult({
    paymentId: p.id, success, providerRef: body.transactionId, amount: success ? Number(body.amount?.value) : null,
    raw: body, failure: success ? undefined : `orange:${body.status}`,
  });
  await setWebhookResult("orange_money", eventKey, result);
  return NextResponse.json({ ok: true });
}
