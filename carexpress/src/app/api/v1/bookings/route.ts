import { api, apiUser, readJson, rateLimit } from "@/server/http";
import { AppError } from "@/server/errors";
import { bookingSchema, clientBookings, createBooking, startPayment } from "@/server/services/bookings";

export const runtime = "nodejs";

/** GET /api/v1/bookings — réservations du client connecté. */
export const GET = api(async (req) => {
  const u = await apiUser(req);
  return { items: await clientBookings(u.id) };
});

/**
 * POST /api/v1/bookings — crée une réservation (mêmes champs et contrôles que le site).
 * Paiement en ligne : la réponse contient l'URL du prestataire (paymentUrl) à ouvrir dans le navigateur ;
 * la confirmation n'intervient qu'à la réception de la notification signée du prestataire.
 * Si aucun prestataire n'est configuré, paymentError = "PAYMENT_NOT_CONFIGURED" et la réservation expire.
 */
export const POST = api(async (req) => {
  const u = await apiUser(req);
  await rateLimit(`booking:${u.id}`, 10, 3600);
  const data = bookingSchema.parse(await readJson(req));
  const bookingId = await createBooking(u.id, data);
  if (data.provider === "cash") return { bookingId, paymentUrl: null, paymentError: null };
  try {
    const p = await startPayment(bookingId, u.id, data.provider, data.plan === "deposit" ? "deposit" : "full");
    return { bookingId, paymentUrl: p.url, paymentError: null };
  } catch (e) {
    return { bookingId, paymentUrl: null, paymentError: (e as AppError).code || "PAYMENT_PROVIDER_ERROR" };
  }
});
