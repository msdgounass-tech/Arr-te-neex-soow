"use server";

import { redirect } from "next/navigation";
import { runAction, rateLimit } from "@/server/http";
import { requireUser } from "@/server/session";
import { bookingSchema, createBooking, startPayment, PROVIDERS, type OnlineProvider } from "@/server/services/bookings";
import { reconcilePayment } from "@/server/payments/reconcile";
import { AppError } from "@/server/errors";
import { db } from "@/server/db";

/** Crée la réservation puis, pour un paiement en ligne, ouvre la session chez le prestataire. */
export async function createBookingAction(input: Record<string, unknown>) {
  const r = await runAction(async () => {
    const u = await requireUser();
    await rateLimit(`booking:${u.id}`, 10, 3600);
    const data = bookingSchema.parse(input);
    const bookingId = await createBooking(u.id, data);
    if (data.provider === "cash") return { bookingId, url: null as string | null, paymentError: null as string | null };
    try {
      const kind = data.plan === "deposit" ? "deposit" : "full";
      const p = await startPayment(bookingId, u.id, data.provider, kind);
      return { bookingId, url: p.url, paymentError: null };
    } catch (e) {
      return { bookingId, url: null, paymentError: (e as AppError).code || "PAYMENT_PROVIDER_ERROR" };
    }
  });
  if (r.ok && r.data && !r.data.url) redirect(r.data.paymentError ? `/paiement/retour/${r.data.bookingId}?etat=erreur` : `/compte/reservations/${r.data.bookingId}?nouvelle=1`);
  return r;
}

/** Relance un paiement (acompte, totalité ou solde) depuis le suivi de la réservation. */
export async function payAction(bookingId: string, provider: string, kind: "full" | "deposit" | "balance") {
  return runAction(async () => {
    const u = await requireUser();
    await rateLimit(`pay:${u.id}`, 20, 3600);
    if (!(PROVIDERS as readonly string[]).includes(provider)) throw new AppError("INVALID_DATA");
    return startPayment(bookingId, u.id, provider as OnlineProvider, kind);
  });
}

/** Demande au prestataire l'état réel du dernier paiement en attente (si la notification tarde). */
export async function refreshPaymentAction(bookingId: string) {
  return runAction(async () => {
    const u = await requireUser();
    await rateLimit(`refresh:${u.id}`, 60, 600);
    const [p] = await db()`select p.id from cx.payments p join cx.bookings b on b.id = p.booking_id
      where p.booking_id = ${bookingId} and b.client_id = ${u.id} and p.status = 'pending' and p.provider_ref is not null
      order by p.created_at desc limit 1`;
    if (!p) return "none";
    try { return await reconcilePayment(p.id); } catch { return "provider_unreachable"; }
  });
}
