import { z } from "zod";
import { db, type Sql } from "../db";
import { AppError, toAppError } from "../errors";
import { integrations } from "../env";
import { cardCheckout, orangeCheckout, waveCheckout, type CheckoutRequest } from "../payments/providers";

export const quoteSchema = z.object({
  vehicleId: z.string().uuid(),
  start: z.string().datetime({ offset: true }),
  end: z.string().datetime({ offset: true }),
  withDriver: z.preprocess((v) => v === true || v === "true" || v === "1", z.boolean()),
  handover: z.enum(["pickup", "delivery"]).default("pickup"),
  deliveryZoneId: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().nullable()).default(null),
  plan: z.enum(["full", "deposit", "cash"]).default("full"),
});
export type QuoteInput = z.infer<typeof quoteSchema>;

export type Quote = {
  days: number; daily_rate: number; rental_amount: number; discount_amount: number; delivery_fee: number;
  insurance_fee: number; insurance_type: string; insurance_partner_name: string | null; security_deposit: number;
  total_amount: number; commission_rate: number; commission_amount: number; owner_amount: number;
  deposit_amount: number; balance_after_deposit: number; payment_plan: string; amount_due_now: number;
};

export async function getQuote(q: QuoteInput): Promise<Quote> {
  try {
    const [r] = await db()`select cx.quote(${q.vehicleId}, ${q.start}, ${q.end}, ${q.withDriver}, ${q.handover},
      ${q.deliveryZoneId}, ${q.plan}) as q`;
    return r.q as Quote;
  } catch (e) {
    throw toAppError(e);
  }
}

export const bookingSchema = quoteSchema.extend({
  deliveryAddress: z.string().trim().max(300).optional().nullable(),
  deliveryLat: z.coerce.number().optional().nullable(),
  deliveryLng: z.coerce.number().optional().nullable(),
  acceptTerms: z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean()),
  note: z.string().trim().max(1000).optional().nullable(),
  provider: z.enum(["wave", "orange_money", "card", "cash"]),
});
export type BookingInput = z.infer<typeof bookingSchema>;

export async function createBooking(clientId: string, b: BookingInput) {
  if ((b.provider === "cash") !== (b.plan === "cash")) throw new AppError("PAYMENT_KIND_MISMATCH");
  if (b.provider !== "cash" && !integrations()[b.provider]) throw new AppError("PROVIDER_NOT_CONFIGURED", 503);
  try {
    const [r] = await db()`select cx.create_booking(${clientId}, ${b.vehicleId}, ${b.start}, ${b.end}, ${b.withDriver},
      ${b.handover}, ${b.deliveryZoneId}, ${b.deliveryAddress ?? null}, ${b.deliveryLat ?? null}, ${b.deliveryLng ?? null},
      ${b.plan}, ${b.acceptTerms}, ${b.note ?? null}) as id`;
    return r.id as string;
  } catch (e) {
    throw toAppError(e);
  }
}

// ── Paiement en ligne ──────────────────────────────────────────────────
export const PROVIDERS = ["wave", "orange_money", "card"] as const;
export type OnlineProvider = (typeof PROVIDERS)[number];

export async function startPayment(bookingId: string, clientId: string, provider: OnlineProvider, kind: "full" | "deposit" | "balance") {
  if (!integrations()[provider]) throw new AppError("PROVIDER_NOT_CONFIGURED", 503);
  const sql = db();
  let payment: { id: string; amount: number; checkout_url: string | null; status: string };
  try {
    const [r] = await sql`select (p).* from (select cx.start_payment(${bookingId}, ${clientId}, ${provider}, ${kind}) as p) s`;
    payment = r as typeof payment;
  } catch (e) {
    throw toAppError(e);
  }
  if (payment.checkout_url) return { paymentId: payment.id, url: payment.checkout_url };

  const [ctx] = await sql`select b.id, b.reference, v.title, u.full_name, u.email::text as email, u.phone
    from cx.bookings b join cx.vehicles v on v.id = b.vehicle_id join cx.users u on u.id = b.client_id where b.id = ${bookingId}`;
  const req: CheckoutRequest = {
    paymentId: payment.id, bookingId, reference: ctx.reference, amount: payment.amount,
    description: `CarExpress ${ctx.reference} — ${ctx.title}`,
    customer: { name: ctx.full_name, email: ctx.email, phone: ctx.phone },
  };
  try {
    const out = provider === "wave" ? await waveCheckout(req) : provider === "orange_money" ? await orangeCheckout(req) : await cardCheckout(req);
    await sql`select cx.attach_payment_checkout(${payment.id}, ${out.providerRef}, ${out.url})`;
    return { paymentId: payment.id, url: out.url };
  } catch (e) {
    await sql`update cx.payments set status = 'failed', failure_reason = ${String((e as AppError).detail || (e as Error).message).slice(0, 200)}
      where id = ${payment.id} and status = 'pending'`;
    throw e instanceof AppError ? e : new AppError("PAYMENT_PROVIDER_ERROR", 502);
  }
}

/** Point d'entrée unique pour un résultat de paiement VÉRIFIÉ. */
export async function recordPaymentResult(args: { paymentId: string; success: boolean; providerRef: string | null; amount: number | null; raw: unknown; failure?: string }) {
  const [r] = await db()`select cx.record_payment_result(${args.paymentId}, ${args.success}, ${args.providerRef}, ${args.amount},
    ${db().json((args.raw ?? {}) as never)}, ${args.failure ?? null}) as result`;
  return r.result as string;
}

/** Journalise une notification reçue. Renvoie false si elle a déjà été traitée (idempotence). */
export async function logWebhook(provider: string, eventKey: string, signatureValid: boolean, payload: unknown, result?: string) {
  const rows = await db()`insert into cx.payment_webhooks(provider, event_key, signature_valid, payload, result)
    values (${provider}, ${eventKey.slice(0, 200)}, ${signatureValid}, ${db().json((payload ?? {}) as never)}, ${result ?? null})
    on conflict (provider, event_key) do nothing returning id`;
  return rows.length > 0;
}

export async function setWebhookResult(provider: string, eventKey: string, result: string) {
  await db()`update cx.payment_webhooks set result = ${result} where provider = ${provider} and event_key = ${eventKey.slice(0, 200)}`;
}

/** Notification non traitée (erreur temporaire) : conservée sous une autre clé pour l'historique, la clé d'origine est libérée. */
export async function releaseWebhook(provider: string, eventKey: string, error: string) {
  await db()`update cx.payment_webhooks set event_key = ${`failed:${eventKey}:${Date.now()}`.slice(0, 200)}, result = ${`error:${error}`.slice(0, 200)}
    where provider = ${provider} and event_key = ${eventKey.slice(0, 200)}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BookingRow = Record<string, any>;

// ── Lecture ────────────────────────────────────────────────────────────
const BOOKING_LIST = (sql: Sql) => sql`
  b.id, b.reference, b.status, b.payment_status, b.payment_plan, b.start_at, b.end_at, b.days, b.with_driver,
  b.handover, b.total_amount, b.amount_due_now, b.amount_paid_online, b.commission_amount, b.owner_amount,
  b.created_at, b.hold_expires_at, v.id as vehicle_id, v.title as vehicle_title,
  (select p.id from cx.vehicle_photos p where p.vehicle_id = v.id order by p.sort limit 1) as photo_id`;

export async function clientBookings(clientId: string) {
  const sql = db();
  await sql`select cx.expire_holds()`;
  return sql`select ${BOOKING_LIST(sql)}, coalesce(o.company_name, o.full_name) as owner_name
    from cx.bookings b join cx.vehicles v on v.id = b.vehicle_id join cx.users o on o.id = b.owner_id
    where b.client_id = ${clientId} order by b.start_at desc`;
}

export async function ownerBookings(ownerId: string, status?: string) {
  const sql = db();
  await sql`select cx.expire_holds()`;
  return sql`select ${BOOKING_LIST(sql)}, c.full_name as client_name, c.phone as client_phone
    from cx.bookings b join cx.vehicles v on v.id = b.vehicle_id join cx.users c on c.id = b.client_id
    where b.owner_id = ${ownerId} ${status ? sql`and b.status = ${status}` : sql`and b.status <> 'expired'`}
    order by b.start_at desc`;
}

export async function bookingDetail(bookingId: string, viewer: { id: string; role: "client" | "owner" | "admin" }) {
  const sql = db();
  await sql`select cx.expire_holds()`;
  const [b] = await sql`
    select b.*, v.title as vehicle_title, v.make, v.model, v.year, v.pickup_address, v.plate_number, v.category,
      ci.name as city_name, z.name as zone_name,
      c.full_name as client_name, c.phone as client_phone, c.email::text as client_email,
      o.full_name as owner_full_name, o.company_name as owner_company, o.phone as owner_phone, o.email::text as owner_email,
      ip.name as partner_name, dz.fee as dz_fee, dzc.name as dz_city, dzz.name as dz_zone,
      (select p.id from cx.vehicle_photos p where p.vehicle_id = v.id order by p.sort limit 1) as photo_id,
      exists (select 1 from cx.reviews r where r.booking_id = b.id) as reviewed
    from cx.bookings b join cx.vehicles v on v.id = b.vehicle_id join cx.cities ci on ci.id = v.city_id
    left join cx.zones z on z.id = v.zone_id
    join cx.users c on c.id = b.client_id join cx.users o on o.id = b.owner_id
    left join cx.insurance_partners ip on ip.id = b.insurance_partner_id
    left join cx.owner_delivery_zones dz on dz.id = b.delivery_zone_id
    left join cx.cities dzc on dzc.id = dz.city_id left join cx.zones dzz on dzz.id = dz.zone_id
    where b.id = ${bookingId}`;
  if (!b) return null;
  if (viewer.role === "client" && b.client_id !== viewer.id) return null;
  if (viewer.role === "owner" && b.owner_id !== viewer.id) return null;
  const confirmed = ["confirmed", "in_progress", "completed"].includes(b.status);
  const events = await sql`select event, actor_role, data, created_at from cx.booking_events where booking_id = ${bookingId} order by created_at`;
  const payments = await sql`select id, provider, kind, amount, status, provider_ref, failure_reason, needs_refund, paid_at, created_at
    from cx.payments where booking_id = ${bookingId} order by created_at`;
  const refunds = await sql`select id, amount, status, reason, provider_ref, processed_at, created_at from cx.refunds where booking_id = ${bookingId} order by created_at`;
  const [preview] = ["pending_payment", "confirmed"].includes(b.status)
    ? await sql`select cx.cancellation_preview(${bookingId}, ${viewer.role}) as p`
    : [{ p: null }];
  return {
    ...b,
    // Coordonnées partagées uniquement une fois la réservation confirmée
    pickup_address: confirmed || viewer.role !== "client" ? b.pickup_address : null,
    owner_phone: confirmed || viewer.role !== "client" ? b.owner_phone : null,
    owner_email: confirmed || viewer.role !== "client" ? b.owner_email : null,
    client_phone: viewer.role !== "client" && (confirmed || viewer.role === "admin") ? b.client_phone : viewer.role === "client" ? b.client_phone : null,
    plate_number: viewer.role === "client" && !confirmed ? null : b.plate_number,
    events, payments, refunds, cancellationPreview: preview.p,
  } as BookingRow & {
    events: BookingRow[]; payments: BookingRow[]; refunds: BookingRow[];
    cancellationPreview: { refund_pct: number; refund_amount: number; amount_paid_online: number; retained_amount: number; policy: string; hours_before_start: number } | null;
  };
}

// ── Actions ────────────────────────────────────────────────────────────
const call = async (fn: () => Promise<unknown>) => {
  try {
    return await fn();
  } catch (e) {
    throw toAppError(e);
  }
};

export const cancelBooking = (bookingId: string, actorId: string, role: "client" | "owner" | "admin", reason: string, refundOverride?: number | null) =>
  call(async () => (await db()`select cx.cancel_booking(${bookingId}, ${actorId}, ${role}, ${reason}, ${refundOverride ?? null}) as r`)[0].r);

export const declareCash = (bookingId: string, ownerId: string, amount: number) =>
  call(() => db()`select cx.declare_cash_received(${bookingId}, ${ownerId}, ${amount})`);

export const markPickedUp = (bookingId: string, ownerId: string) => call(() => db()`select cx.mark_picked_up(${bookingId}, ${ownerId})`);
export const markReturned = (bookingId: string, ownerId: string) => call(() => db()`select cx.mark_returned(${bookingId}, ${ownerId})`);

export async function paymentStatus(bookingId: string, clientId: string) {
  await db()`select cx.expire_holds()`;
  const [b] = await db()`select id, reference, status, payment_status, payment_plan, amount_paid_online, total_amount, hold_expires_at
    from cx.bookings where id = ${bookingId} and client_id = ${clientId}`;
  if (!b) throw new AppError("BOOKING_NOT_FOUND", 404);
  const [p] = await db()`select provider, status, failure_reason from cx.payments where booking_id = ${bookingId} order by created_at desc limit 1`;
  return {
    id: b.id as string, reference: b.reference as string, status: b.status as string, paymentStatus: b.payment_status as string,
    paymentPlan: b.payment_plan as string, amountPaidOnline: b.amount_paid_online as number, totalAmount: b.total_amount as number,
    holdExpiresAt: b.hold_expires_at ? (b.hold_expires_at as Date).toISOString() : null,
    lastPayment: p ? { provider: p.provider as string, status: p.status as string, failureReason: p.failure_reason as string | null } : null,
  };
}
