import { env } from "../env";
import { AppError } from "../errors";
import { hmacHex, parseSignatureHeader, safeEqual, sha512 } from "../crypto";

/**
 * Intégrations des prestataires de paiement compatibles avec le Sénégal.
 *  - Wave : API Checkout (https://docs.wave.com/checkout) — webhook signé HMAC-SHA256.
 *  - Orange Money : API marchand Sonatel (QR code / lien Max it) — callback protégé par jeton.
 *  - Carte Visa / Mastercard : PayDunya (https://developers.paydunya.com) — IPN vérifié par
 *    hachage de la clé principale PUIS relecture de la facture auprès de PayDunya.
 * Une transaction n'est JAMAIS considérée comme payée sans confirmation vérifiée du prestataire.
 */
export type CheckoutRequest = {
  paymentId: string;
  bookingId: string;
  reference: string;
  amount: number;
  description: string;
  customer: { name: string; email: string; phone: string };
};
export type CheckoutResult = { providerRef: string; url: string };

const returnUrl = (bookingId: string, status: string) => `${env.siteUrl}/paiement/retour/${bookingId}?etat=${status}`;

// ── Wave ───────────────────────────────────────────────────────────────

export async function waveCheckout(r: CheckoutRequest): Promise<CheckoutResult> {
  if (!env.wave.apiKey) throw new AppError("PROVIDER_NOT_CONFIGURED", 503);
  const res = await fetch(`${env.wave.apiBase}/checkout/sessions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.wave.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": r.paymentId },
    body: JSON.stringify({
      amount: String(r.amount),
      currency: "XOF",
      client_reference: r.paymentId,
      success_url: returnUrl(r.bookingId, "ok"),
      error_url: returnUrl(r.bookingId, "erreur"),
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.wave_launch_url) throw new AppError("PAYMENT_PROVIDER_ERROR", 502, `wave:${json.code || res.status}`);
  return { providerRef: json.id, url: json.wave_launch_url };
}

/** En-tête « Wave-Signature: t=<timestamp>,v1=<hmac> » ; HMAC-SHA256(secret, timestamp + corps brut). */
export function verifyWaveSignature(rawBody: string, header: string | null, secret = env.wave.webhookSecret, toleranceSec = 300) {
  if (!secret) return false;
  const { t, v1 } = parseSignatureHeader(header);
  if (!t || !v1.length || !/^\d+$/.test(t)) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) return false;
  const expected = hmacHex(secret, t + rawBody);
  return v1.some((s) => safeEqual(s, expected));
}

export async function waveSession(id: string) {
  const res = await fetch(`${env.wave.apiBase}/checkout/sessions/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${env.wave.apiKey}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`wave session ${res.status}`);
  return (await res.json()) as {
    id: string; amount: string; currency: string; client_reference: string;
    payment_status: "processing" | "cancelled" | "succeeded"; checkout_status: "open" | "complete" | "expired"; transaction_id?: string;
  };
}

/** Remboursement Wave (API Checkout) — utilisé par l'administration si configuré. */
export async function waveRefund(sessionId: string) {
  if (!env.wave.apiKey) throw new AppError("PROVIDER_NOT_CONFIGURED", 503);
  const res = await fetch(`${env.wave.apiBase}/checkout/sessions/${encodeURIComponent(sessionId)}/refund`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.wave.apiKey}` },
  });
  if (!res.ok) throw new AppError("PAYMENT_PROVIDER_ERROR", 502, `wave_refund:${res.status}`);
}

// ── Orange Money (Sonatel) ─────────────────────────────────────────────
async function orangeToken() {
  const res = await fetch(`${env.orange.baseUrl}/oauth/v1/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: env.orange.clientId || "", client_secret: env.orange.clientSecret || "" }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) throw new AppError("PAYMENT_PROVIDER_ERROR", 502, `orange_auth:${res.status}`);
  return json.access_token as string;
}

export async function orangeCheckout(r: CheckoutRequest): Promise<CheckoutResult> {
  if (!env.orange.clientId || !env.orange.merchantCode) throw new AppError("PROVIDER_NOT_CONFIGURED", 503);
  const token = await orangeToken();
  const res = await fetch(`${env.orange.baseUrl}/api/eWallet/v4/qrcode`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: { unit: "XOF", value: r.amount },
      code: env.orange.merchantCode,
      name: env.orange.merchantName,
      callbackSuccessUrl: returnUrl(r.bookingId, "ok"),
      callbackCancelUrl: returnUrl(r.bookingId, "annule"),
      validity: 900,
      metadata: { payment_id: r.paymentId, reference: r.reference },
    }),
  });
  const json = await res.json().catch(() => ({}));
  const link = json.deepLinks?.MAXIT || json.deepLinks?.OM || json.deepLink || json.shortLink;
  if (!res.ok || !link) throw new AppError("PAYMENT_PROVIDER_ERROR", 502, `orange:${json.detail || res.status}`);
  return { providerRef: json.qrId || json.reference || r.paymentId, url: link };
}

export function verifyOrangeToken(token: string | null) {
  return !!env.orange.webhookToken && !!token && safeEqual(token, env.orange.webhookToken);
}

// ── Carte bancaire : PayDunya ──────────────────────────────────────────
const paydunyaBase = () => env.paydunya.apiBase || (env.paydunya.mode === "test" ? "https://app.paydunya.com/sandbox-api/v1" : "https://app.paydunya.com/api/v1");
const paydunyaHeaders = () => ({
  "Content-Type": "application/json",
  "PAYDUNYA-MASTER-KEY": env.paydunya.masterKey || "",
  "PAYDUNYA-PRIVATE-KEY": env.paydunya.privateKey || "",
  "PAYDUNYA-TOKEN": env.paydunya.token || "",
});

export async function cardCheckout(r: CheckoutRequest): Promise<CheckoutResult> {
  if (!env.paydunya.masterKey || !env.paydunya.privateKey || !env.paydunya.token) throw new AppError("PROVIDER_NOT_CONFIGURED", 503);
  const res = await fetch(`${paydunyaBase()}/checkout-invoice/create`, {
    method: "POST",
    headers: paydunyaHeaders(),
    body: JSON.stringify({
      invoice: {
        total_amount: r.amount,
        description: r.description,
        customer: { name: r.customer.name, email: r.customer.email, phone: r.customer.phone.replace(/^\+221/, "") },
        channels: ["card"],
      },
      store: { name: "CarExpress", website_url: env.siteUrl },
      actions: {
        cancel_url: returnUrl(r.bookingId, "annule"),
        return_url: returnUrl(r.bookingId, "ok"),
        callback_url: `${env.siteUrl}/api/webhooks/card`,
      },
      custom_data: { payment_id: r.paymentId, reference: r.reference },
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.response_code !== "00" || !json.token) throw new AppError("PAYMENT_PROVIDER_ERROR", 502, `paydunya:${json.response_code || res.status}`);
  return { providerRef: json.token, url: json.response_text };
}

/** L'IPN PayDunya contient data[hash] = SHA-512(clé principale). */
export function verifyPaydunyaHash(hash: string | null, masterKey = env.paydunya.masterKey) {
  return !!masterKey && !!hash && safeEqual(hash.toLowerCase(), sha512(masterKey));
}

export async function paydunyaConfirm(token: string) {
  const res = await fetch(`${paydunyaBase()}/checkout-invoice/confirm/${encodeURIComponent(token)}`, { headers: paydunyaHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`paydunya confirm ${res.status}`);
  return (await res.json()) as {
    response_code: string; status: "pending" | "completed" | "cancelled" | "failed";
    invoice?: { total_amount: number | string; token: string }; custom_data?: { payment_id?: string };
  };
}
