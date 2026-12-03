import { db } from "../db";
import { paydunyaConfirm, waveSession } from "./providers";
import { recordPaymentResult } from "../services/bookings";

/**
 * Relit l'état d'un paiement directement auprès du prestataire (source de vérité) et l'enregistre.
 * Utilisé par les webhooks (double vérification) et par la page de retour si la notification tarde.
 * Orange Money n'expose pas de relecture simple : seul son callback authentifié fait foi.
 */
export async function reconcilePayment(paymentId: string): Promise<string> {
  const [p] = await db()`select id, provider, status, provider_ref, amount from cx.payments where id = ${paymentId}`;
  if (!p) return "unknown_payment";
  if (p.status === "succeeded" || !p.provider_ref) return `skip:${p.status}`;

  if (p.provider === "wave") {
    const s = await waveSession(p.provider_ref);
    if (s.client_reference !== paymentId) return "reference_mismatch";
    if (s.payment_status === "succeeded") {
      return recordPaymentResult({ paymentId, success: true, providerRef: s.id, amount: Number(s.amount), raw: s });
    }
    if (s.checkout_status === "expired" || s.payment_status === "cancelled") {
      return recordPaymentResult({ paymentId, success: false, providerRef: s.id, amount: null, raw: s, failure: `wave:${s.payment_status}/${s.checkout_status}` });
    }
    return "still_pending";
  }

  if (p.provider === "card") {
    const c = await paydunyaConfirm(p.provider_ref);
    if (c.custom_data?.payment_id && c.custom_data.payment_id !== paymentId) return "reference_mismatch";
    if (c.status === "completed") {
      return recordPaymentResult({ paymentId, success: true, providerRef: p.provider_ref, amount: Number(c.invoice?.total_amount), raw: c });
    }
    if (c.status === "cancelled" || c.status === "failed") {
      return recordPaymentResult({ paymentId, success: false, providerRef: p.provider_ref, amount: null, raw: c, failure: `paydunya:${c.status}` });
    }
    return "still_pending";
  }
  return "no_reconcile";
}
