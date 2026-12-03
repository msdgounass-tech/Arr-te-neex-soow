import { z } from "zod";
import { db } from "../db";
import { AppError, toAppError } from "../errors";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, putObject, readUpload } from "../storage";
import { cardsByIds } from "./vehicles";

// ── Favoris ────────────────────────────────────────────────────────────
export async function toggleFavorite(userId: string, vehicleId: string) {
  const sql = db();
  const del = await sql`delete from cx.favorites where user_id = ${userId} and vehicle_id = ${vehicleId} returning vehicle_id`;
  if (del.length) return false;
  const [v] = await sql`select id from cx.vehicles where id = ${vehicleId} and status = 'published'`;
  if (!v) throw new AppError("VEHICLE_NOT_FOUND", 404);
  await sql`insert into cx.favorites(user_id, vehicle_id) values (${userId}, ${vehicleId}) on conflict do nothing`;
  return true;
}

export async function favoriteIds(userId: string) {
  return (await db()`select vehicle_id from cx.favorites where user_id = ${userId}`).map((r) => r.vehicle_id as string);
}

export async function favorites(userId: string) {
  const ids = (await db()`select vehicle_id from cx.favorites where user_id = ${userId} order by created_at desc`).map((r) => r.vehicle_id as string);
  const cards = await cardsByIds(ids);
  return ids.map((id) => cards.find((c) => c.id === id)).filter(Boolean) as Awaited<ReturnType<typeof cardsByIds>>;
}

// ── Avis ───────────────────────────────────────────────────────────────
export const reviewSchema = z.object({ rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(2000).default("") });

export async function createReview(bookingId: string, clientId: string, r: z.infer<typeof reviewSchema>) {
  try {
    const [row] = await db()`select cx.create_review(${bookingId}, ${clientId}, ${r.rating}, ${r.comment}) as id`;
    return row.id as string;
  } catch (e) {
    throw toAppError(e);
  }
}

export async function replyToReview(ownerId: string, reviewId: string, reply: string) {
  const [r] = await db()`update cx.reviews set owner_reply = ${reply.trim().slice(0, 1000) || null}
    where id = ${reviewId} and owner_id = ${ownerId} returning id`;
  if (!r) throw new AppError("NOT_FOUND", 404);
}

export async function ownerReviews(ownerId: string) {
  return db()`select r.id, r.rating, r.comment, r.owner_reply, r.status, r.created_at, v.title as vehicle_title, b.reference,
      split_part(u.full_name, ' ', 1) as author
    from cx.reviews r join cx.vehicles v on v.id = r.vehicle_id join cx.bookings b on b.id = r.booking_id join cx.users u on u.id = r.client_id
    where r.owner_id = ${ownerId} order by r.created_at desc`;
}

// ── Messagerie ─────────────────────────────────────────────────────────
/** Ouvre (ou retrouve) la conversation entre un client et le propriétaire d'un véhicule. */
export async function openConversation(clientId: string, vehicleId: string, bookingId?: string | null) {
  const sql = db();
  const [v] = await sql`select owner_id from cx.vehicles where id = ${vehicleId}`;
  if (!v || v.owner_id === clientId) throw new AppError("CONVERSATION_NOT_ALLOWED");
  const [existing] = await sql`select id from cx.conversations where client_id = ${clientId} and owner_id = ${v.owner_id} and vehicle_id = ${vehicleId}`;
  if (existing) {
    if (bookingId) await sql`update cx.conversations set booking_id = ${bookingId} where id = ${existing.id} and booking_id is null`;
    return existing.id as string;
  }
  const [c] = await sql`insert into cx.conversations(vehicle_id, booking_id, client_id, owner_id)
    values (${vehicleId}, ${bookingId ?? null}, ${clientId}, ${v.owner_id}) returning id`;
  return c.id as string;
}

async function participant(userId: string, conversationId: string) {
  const [c] = await db()`select * from cx.conversations where id = ${conversationId} and (client_id = ${userId} or owner_id = ${userId})`;
  if (!c) throw new AppError("NOT_FOUND", 404);
  return c as { id: string; client_id: string; owner_id: string; vehicle_id: string | null; booking_id: string | null };
}

export async function sendMessage(userId: string, conversationId: string, body: string) {
  const c = await participant(userId, conversationId);
  const text = body.trim();
  if (!text || text.length > 4000) throw new AppError("INVALID_DATA");
  const sql = db();
  const [{ n }] = await sql`select count(*)::int as n from cx.messages where sender_id = ${userId} and created_at > now() - interval '1 minute'`;
  if (n >= 20) throw new AppError("RATE_LIMITED", 429);
  const [m] = await sql`insert into cx.messages(conversation_id, sender_id, body) values (${conversationId}, ${userId}, ${text}) returning id, created_at`;
  await sql`update cx.conversations set last_message_at = now() where id = ${conversationId}`;
  const to = c.client_id === userId ? c.owner_id : c.client_id;
  // Une seule notification tant que les messages précédents ne sont pas lus
  const [unread] = await sql`select count(*)::int as n from cx.messages where conversation_id = ${conversationId} and sender_id = ${userId} and read_at is null`;
  if (unread.n <= 1) {
    await sql`select cx.notify(${to}, 'message_new', ${sql.json({ preview: text.slice(0, 80) } as never)}, ${"/compte/messages/" + conversationId})`;
  }
  return m.id as string;
}

export async function conversations(userId: string) {
  return db()`
    select c.id, c.vehicle_id, c.booking_id, c.last_message_at, v.title as vehicle_title,
      case when c.client_id = ${userId} then coalesce(o.company_name, o.full_name) else cl.full_name end as other_name,
      case when c.client_id = ${userId} then 'owner' else 'client' end as other_role,
      (select body from cx.messages m where m.conversation_id = c.id order by created_at desc limit 1) as last_body,
      (select count(*)::int from cx.messages m where m.conversation_id = c.id and m.sender_id <> ${userId} and m.read_at is null) as unread
    from cx.conversations c left join cx.vehicles v on v.id = c.vehicle_id
    join cx.users o on o.id = c.owner_id join cx.users cl on cl.id = c.client_id
    where c.client_id = ${userId} or c.owner_id = ${userId}
    order by c.last_message_at desc`;
}

export async function conversationMessages(userId: string, conversationId: string) {
  const c = await participant(userId, conversationId);
  const sql = db();
  await sql`update cx.messages set read_at = now() where conversation_id = ${conversationId} and sender_id <> ${userId} and read_at is null`;
  const messages = await sql`select id, sender_id, body, created_at, read_at from cx.messages where conversation_id = ${conversationId} order by created_at limit 500`;
  const [meta] = await sql`select v.title as vehicle_title, b.reference,
      case when ${c.client_id} = ${userId} then coalesce(o.company_name, o.full_name) else cl.full_name end as other_name
    from cx.conversations k left join cx.vehicles v on v.id = k.vehicle_id left join cx.bookings b on b.id = k.booking_id
    join cx.users o on o.id = k.owner_id join cx.users cl on cl.id = k.client_id where k.id = ${conversationId}`;
  return { conversation: c, meta, messages };
}

// ── Notifications ──────────────────────────────────────────────────────
export async function notifications(userId: string, limit = 50) {
  return db()`select id, type, data, link, read_at, created_at from cx.notifications where user_id = ${userId} order by created_at desc limit ${limit}`;
}
export async function unreadCounts(userId: string) {
  const [r] = await db()`select
      (select count(*)::int from cx.notifications where user_id = ${userId} and read_at is null) as notifications,
      (select count(*)::int from cx.messages m join cx.conversations c on c.id = m.conversation_id
        where (c.client_id = ${userId} or c.owner_id = ${userId}) and m.sender_id <> ${userId} and m.read_at is null) as messages`;
  return r as { notifications: number; messages: number };
}
export async function markNotificationsRead(userId: string, id?: string) {
  await db()`update cx.notifications set read_at = now() where user_id = ${userId} and read_at is null ${id ? db()`and id = ${id}` : db()``}`;
}

// ── Assistance, incidents, signalements ───────────────────────────────
export const ticketSchema = z.object({
  category: z.enum(["general", "booking", "payment", "payout", "account", "vehicle", "dispute", "incident"]),
  subject: z.string().trim().min(4).max(160),
  body: z.string().trim().min(10).max(5000),
  bookingId: z.string().uuid().optional().nullable(),
});

export async function createTicket(userId: string, t: z.infer<typeof ticketSchema>) {
  const sql = db();
  if (t.bookingId) {
    const [b] = await sql`select id from cx.bookings where id = ${t.bookingId} and (client_id = ${userId} or owner_id = ${userId})`;
    if (!b) throw new AppError("BOOKING_NOT_FOUND", 404);
  }
  const [{ n }] = await sql`select count(*)::int as n from cx.support_tickets where user_id = ${userId} and created_at > now() - interval '1 hour'`;
  if (n >= 5) throw new AppError("RATE_LIMITED", 429);
  return sql.begin(async (tx) => {
    const [k] = await tx`insert into cx.support_tickets(user_id, booking_id, category, subject, priority)
      values (${userId}, ${t.bookingId ?? null}, ${t.category}, ${t.subject}, ${t.category === "dispute" || t.category === "incident" ? "high" : "normal"}) returning id`;
    await tx`insert into cx.ticket_messages(ticket_id, author_id, body) values (${k.id}, ${userId}, ${t.body})`;
    return k.id as string;
  });
}

export async function ticketReply(userId: string, ticketId: string, body: string, asStaff: boolean) {
  const sql = db();
  const [k] = asStaff
    ? await sql`select id, user_id from cx.support_tickets where id = ${ticketId}`
    : await sql`select id, user_id from cx.support_tickets where id = ${ticketId} and user_id = ${userId}`;
  if (!k) throw new AppError("NOT_FOUND", 404);
  const text = body.trim();
  if (!text) throw new AppError("INVALID_DATA");
  await sql`insert into cx.ticket_messages(ticket_id, author_id, is_staff, body) values (${ticketId}, ${userId}, ${asStaff}, ${text.slice(0, 5000)})`;
  await sql`update cx.support_tickets set status = ${asStaff ? "pending" : "open"} where id = ${ticketId} and status <> 'closed'`;
  if (asStaff) await sql`select cx.notify(${k.user_id}, 'ticket_reply', '{}'::jsonb, ${"/compte/assistance/" + ticketId})`;
}

export async function userTickets(userId: string) {
  return db()`select t.id, t.category, t.subject, t.status, t.created_at, t.updated_at, b.reference
    from cx.support_tickets t left join cx.bookings b on b.id = t.booking_id where t.user_id = ${userId} order by t.updated_at desc`;
}

export async function ticketDetail(ticketId: string, userId: string | null) {
  const sql = db();
  const [t] = await sql`select t.*, b.reference, u.full_name, u.email::text as email, u.phone from cx.support_tickets t
    join cx.users u on u.id = t.user_id left join cx.bookings b on b.id = t.booking_id
    where t.id = ${ticketId} ${userId ? sql`and t.user_id = ${userId}` : sql``}`;
  if (!t) return null;
  const messages = await sql`select m.id, m.body, m.is_staff, m.created_at, u.full_name from cx.ticket_messages m
    join cx.users u on u.id = m.author_id where m.ticket_id = ${ticketId} order by m.created_at`;
  return { t, messages };
}

export const incidentSchema = z.object({
  type: z.enum(["damage", "accident", "breakdown", "theft", "fine", "other"]),
  description: z.string().trim().min(10).max(5000),
  occurredAt: z.string().optional().nullable(),
});

export async function declareIncident(userId: string, bookingId: string, i: z.infer<typeof incidentSchema>, photos: File[] = []) {
  const sql = db();
  const [b] = await sql`select id, reference, client_id, owner_id from cx.bookings where id = ${bookingId} and (client_id = ${userId} or owner_id = ${userId})
    and status in ('confirmed', 'in_progress', 'completed')`;
  if (!b) throw new AppError("BOOKING_NOT_FOUND", 404);
  const paths: string[] = [];
  for (const f of photos.slice(0, 6)) {
    const { buf, mime } = await readUpload(f, IMAGE_TYPES, MAX_IMAGE_BYTES);
    paths.push(await putObject(`incidents/${bookingId}`, buf, mime));
  }
  const occurred = i.occurredAt && !Number.isNaN(Date.parse(i.occurredAt)) ? new Date(i.occurredAt) : null;
  const [row] = await sql`insert into cx.incidents(booking_id, reporter_id, type, description, occurred_at, photo_paths)
    values (${bookingId}, ${userId}, ${i.type}, ${i.description}, ${occurred}, ${paths}) returning id`;
  const other = b.client_id === userId ? b.owner_id : b.client_id;
  await sql`select cx.log_booking(${bookingId}, ${userId}, ${b.client_id === userId ? "client" : "owner"}, 'incident_declared', ${sql.json({ type: i.type } as never)})`;
  await sql`select cx.notify(${other}, 'incident_new', ${sql.json({ reference: b.reference, type: i.type } as never)}, null)`;
  return row.id as string;
}

export const reportSchema = z.object({
  targetType: z.enum(["vehicle", "user", "review", "message"]),
  targetId: z.string().uuid(),
  reason: z.enum(["fraud", "inappropriate", "misleading", "safety", "spam", "other"]),
  details: z.string().trim().max(2000).optional(),
});

export async function createReport(userId: string, r: z.infer<typeof reportSchema>) {
  const sql = db();
  const [{ n }] = await sql`select count(*)::int as n from cx.reports where reporter_id = ${userId} and created_at > now() - interval '1 day'`;
  if (n >= 10) throw new AppError("RATE_LIMITED", 429);
  await sql`insert into cx.reports(reporter_id, target_type, target_id, reason, details) values (${userId}, ${r.targetType}, ${r.targetId}, ${r.reason}, ${r.details || null})`;
}

// ── Profil ─────────────────────────────────────────────────────────────
export const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  locale: z.enum(["fr", "en", "wo"]),
  cityId: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().nullable()),
  birthDate: z.preprocess((v) => (v === "" || v == null ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()),
  bio: z.string().trim().max(1000).optional().nullable(),
  companyName: z.string().trim().max(160).optional().nullable(),
});

export async function updateProfile(userId: string, p: z.infer<typeof profileSchema>) {
  if (p.birthDate) {
    const age = (Date.now() - Date.parse(p.birthDate)) / (365.25 * 86400_000);
    if (age < 18 || age > 100) throw new AppError("INVALID_DATA");
  }
  // Anti-fraude : la date de naissance ne peut plus changer une fois la pièce d'identité validée.
  const [cur] = await db()`select to_char(birth_date, 'YYYY-MM-DD') as b,
    exists (select 1 from cx.documents d where d.user_id = ${userId} and d.type in ('id_card', 'passport') and d.status = 'approved') as idok
    from cx.users where id = ${userId}`;
  if (cur?.idok && cur.b && cur.b !== p.birthDate) throw new AppError("BIRTHDATE_LOCKED");
  await db()`update cx.users set full_name = ${p.fullName}, locale = ${p.locale}, city_id = ${p.cityId}, birth_date = ${p.birthDate},
    bio = ${p.bio || null}, company_name = case when is_owner and owner_type <> 'individual' then coalesce(${p.companyName || null}, company_name) else company_name end
    where id = ${userId}`;
}

export async function becomeOwner(userId: string, ownerType: "individual" | "agency" | "company", companyName?: string | null) {
  if (ownerType !== "individual" && !companyName?.trim()) throw new AppError("COMPANY_NAME_REQUIRED");
  await db()`update cx.users set is_owner = true, owner_type = ${ownerType}, company_name = ${ownerType === "individual" ? null : companyName!.trim()}
    where id = ${userId}`;
}

export const deliveryZoneSchema = z.object({
  cityId: z.coerce.number().int().positive(),
  zoneId: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().nullable()),
  fee: z.coerce.number().int().min(0).max(500000),
});

export async function saveDeliveryZone(ownerId: string, z: z.infer<typeof deliveryZoneSchema>) {
  await db()`insert into cx.owner_delivery_zones(owner_id, city_id, zone_id, fee) values (${ownerId}, ${z.cityId}, ${z.zoneId}, ${z.fee})
    on conflict (owner_id, city_id, coalesce(zone_id, 0)) do update set fee = excluded.fee, active = true`;
}
export async function removeDeliveryZone(ownerId: string, id: number) {
  await db()`update cx.owner_delivery_zones set active = false where id = ${id} and owner_id = ${ownerId}`;
}
export async function deliveryZones(ownerId: string) {
  return db()`select d.id, d.fee, d.city_id, d.zone_id, c.name as city_name, z.name as zone_name from cx.owner_delivery_zones d
    join cx.cities c on c.id = d.city_id left join cx.zones z on z.id = d.zone_id where d.owner_id = ${ownerId} and d.active order by c.sort, z.name nulls first`;
}
