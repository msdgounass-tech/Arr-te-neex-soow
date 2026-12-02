import { z } from "zod";
import { db } from "../db";
import { AppError, toAppError } from "../errors";
import { publicationChecklist } from "./vehicles";
import { revokeAllSessions } from "./auth";

export const ADMIN_PERMISSIONS = [
  "users", "vehicles", "bookings", "payments", "payouts", "documents", "disputes", "reviews", "featured", "support", "settings", "admins",
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export async function assertAdmin(adminId: string, permission: AdminPermission) {
  const [r] = await db()`select cx.is_admin(${adminId}, ${permission}) as ok`;
  if (!r.ok) throw new AppError("FORBIDDEN", 403);
}

export async function audit(actorId: string, action: string, entity: string, entityId: string | null, data: object = {}, ip?: string | null) {
  await db()`insert into cx.audit_log(actor_id, action, entity, entity_id, data, ip)
    values (${actorId}, ${action}, ${entity}, ${entityId}, ${db().json(data as never)}, ${ip ?? null})`;
}

// ── Utilisateurs ───────────────────────────────────────────────────────
export async function setUserStatus(adminId: string, userId: string, status: "active" | "suspended", reason?: string) {
  await assertAdmin(adminId, "users");
  if (adminId === userId) throw new AppError("SELF_ACTION");
  if (status === "suspended" && !reason?.trim()) throw new AppError("REASON_REQUIRED");
  const [u] = await db()`update cx.users set status = ${status}, suspended_reason = ${status === "suspended" ? reason!.trim() : null}
    where id = ${userId} and status <> 'deleted' returning id`;
  if (!u) throw new AppError("NOT_FOUND", 404);
  if (status === "suspended") {
    await revokeAllSessions(userId);
    // Les annonces d'un compte suspendu disparaissent de la recherche (filtre sur le statut du propriétaire).
  }
  await audit(adminId, `user.${status}`, "user", userId, { reason });
  await db()`select cx.notify(${userId}, ${status === "suspended" ? "account_suspended" : "account_reactivated"}, ${db().json({ reason: reason || "" } as never)}, null)`;
}

export async function listUsers(f: { q?: string; role?: "client" | "owner" | "admin"; status?: string; page?: number }) {
  const sql = db();
  const page = Math.max(1, f.page || 1);
  const q = f.q?.trim();
  const rows = await sql`
    select u.id, u.full_name, u.email::text as email, u.phone, u.is_owner, u.owner_type, u.company_name, u.status,
      u.email_verified_at, u.phone_verified_at, u.created_at, a.is_super, a.permissions,
      (select count(*)::int from cx.vehicles v where v.owner_id = u.id and v.status <> 'archived') as vehicles,
      (select count(*)::int from cx.bookings b where b.client_id = u.id) as bookings,
      count(*) over() as total
    from cx.users u left join cx.admin_members a on a.user_id = u.id
    where u.status <> 'deleted'
      ${q ? sql`and (u.full_name ilike ${"%" + q + "%"} or u.email::text ilike ${"%" + q + "%"} or u.phone like ${"%" + q.replace(/\s/g, "") + "%"} or u.company_name ilike ${"%" + q + "%"})` : sql``}
      ${f.role === "owner" ? sql`and u.is_owner` : f.role === "client" ? sql`and not u.is_owner` : f.role === "admin" ? sql`and a.user_id is not null` : sql``}
      ${f.status ? sql`and u.status = ${f.status}` : sql``}
    order by u.created_at desc limit 30 offset ${(page - 1) * 30}`;
  return { rows, total: rows.length ? Number(rows[0].total) : 0, page };
}

export async function userDetail(userId: string) {
  const sql = db();
  const [u] = await sql`select u.*, u.email::text as email, a.is_super, a.permissions, c.name as city_name
    from cx.users u left join cx.admin_members a on a.user_id = u.id left join cx.cities c on c.id = u.city_id where u.id = ${userId}`;
  if (!u) return null;
  delete u.password_hash;
  const docs = await sql`select id, type, status, vehicle_id, expires_on, created_at from cx.documents where user_id = ${userId} order by created_at desc`;
  const vehicles = await sql`select id, title, status, created_at from cx.vehicles where owner_id = ${userId} order by created_at desc`;
  const bookings = await sql`select id, reference, status, payment_status, total_amount, start_at from cx.bookings
    where client_id = ${userId} or owner_id = ${userId} order by created_at desc limit 50`;
  return { u, docs, vehicles, bookings };
}

// ── Documents ──────────────────────────────────────────────────────────
export const reviewDocSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().max(500).optional(),
  documentNumber: z.string().trim().max(60).optional(),
  issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
});

export async function reviewDocument(adminId: string, documentId: string, input: z.infer<typeof reviewDocSchema>) {
  await assertAdmin(adminId, "documents");
  if (input.decision === "rejected" && !input.reason) throw new AppError("REASON_REQUIRED");
  const [d] = await db()`update cx.documents set status = ${input.decision}, rejection_reason = ${input.decision === "rejected" ? input.reason! : null},
      document_number = coalesce(${input.documentNumber || null}, document_number),
      issued_on = coalesce(${input.issuedOn || null}::date, issued_on),
      expires_on = coalesce(${input.expiresOn || null}::date, expires_on),
      reviewed_by = ${adminId}, reviewed_at = now()
    where id = ${documentId} returning user_id, type`;
  if (!d) throw new AppError("NOT_FOUND", 404);
  await audit(adminId, `document.${input.decision}`, "document", documentId, { type: d.type, reason: input.reason });
  await db()`select cx.notify(${d.user_id}, ${"document_" + input.decision}, ${db().json({ type: d.type, reason: input.reason || "" } as never)}, '/compte/documents')`;
}

// ── Annonces ───────────────────────────────────────────────────────────
export async function approveVehicle(adminId: string, vehicleId: string) {
  await assertAdmin(adminId, "vehicles");
  const missing = await publicationChecklist(vehicleId, true);
  if (missing.length) throw new AppError("PUBLICATION_REQUIREMENTS", 400, missing.join(","));
  const [v] = await db()`update cx.vehicles set status = 'published', rejection_reason = null
    where id = ${vehicleId} and status in ('pending_review', 'suspended') returning owner_id, title`;
  if (!v) throw new AppError("INVALID_STATUS");
  await audit(adminId, "vehicle.approve", "vehicle", vehicleId);
  await db()`select cx.notify(${v.owner_id}, 'vehicle_published', ${db().json({ vehicle: v.title } as never)}, ${"/proprietaire/voitures/" + vehicleId})`;
}

export async function rejectVehicle(adminId: string, vehicleId: string, reason: string, suspend = false) {
  await assertAdmin(adminId, "vehicles");
  if (!reason.trim()) throw new AppError("REASON_REQUIRED");
  const status = suspend ? "suspended" : "rejected";
  const [v] = await db()`update cx.vehicles set status = ${status}, rejection_reason = ${reason.trim()}, featured_until = null
    where id = ${vehicleId} and status <> 'archived' returning owner_id, title`;
  if (!v) throw new AppError("NOT_FOUND", 404);
  await audit(adminId, `vehicle.${status}`, "vehicle", vehicleId, { reason });
  await db()`select cx.notify(${v.owner_id}, ${"vehicle_" + status}, ${db().json({ vehicle: v.title, reason } as never)}, ${"/proprietaire/voitures/" + vehicleId})`;
}

export async function listVehiclesAdmin(f: { status?: string; q?: string }) {
  const sql = db();
  return sql`select v.id, v.title, v.make, v.model, v.year, v.status, v.category, v.created_at, v.updated_at, v.featured_until,
      c.name as city_name, u.full_name as owner_name, u.company_name, u.owner_type,
      (select count(*)::int from cx.vehicle_photos p where p.vehicle_id = v.id) as photos
    from cx.vehicles v join cx.users u on u.id = v.owner_id join cx.cities c on c.id = v.city_id
    where true ${f.status ? sql`and v.status = ${f.status}` : sql`and v.status <> 'archived'`}
      ${f.q ? sql`and (v.title || ' ' || v.make || ' ' || v.model || ' ' || v.plate_number) ilike ${"%" + f.q + "%"}` : sql``}
    order by case when v.status = 'pending_review' then 0 else 1 end, v.updated_at desc limit 200`;
}

// ── Mise en avant ──────────────────────────────────────────────────────
export async function decideFeatured(adminId: string, requestId: string, approve: boolean) {
  await assertAdmin(adminId, "featured");
  const [r] = await db()`update cx.featured_requests set status = ${approve ? "approved" : "rejected"}, decided_by = ${adminId}, decided_at = now()
    where id = ${requestId} and status = 'pending' returning vehicle_id, owner_id, days`;
  if (!r) throw new AppError("INVALID_STATUS");
  if (approve) {
    await db()`update cx.vehicles set featured_until = greatest(coalesce(featured_until, now()), now()) + make_interval(days => ${r.days})
      where id = ${r.vehicle_id} and status = 'published'`;
  }
  await audit(adminId, approve ? "featured.approve" : "featured.reject", "vehicle", r.vehicle_id, { days: r.days });
  await db()`select cx.notify(${r.owner_id}, ${approve ? "featured_approved" : "featured_rejected"}, ${db().json({ days: r.days } as never)}, '/proprietaire/voitures')`;
}

export async function setFeatured(adminId: string, vehicleId: string, days: number | null) {
  await assertAdmin(adminId, "featured");
  await db()`update cx.vehicles set featured_until = ${days ? db()`now() + make_interval(days => ${days})` : null}
    where id = ${vehicleId} and status = 'published'`;
  await audit(adminId, "featured.set", "vehicle", vehicleId, { days });
}

// ── Avis ───────────────────────────────────────────────────────────────
export async function moderateReview(adminId: string, reviewId: string, status: "published" | "hidden", note?: string) {
  await assertAdmin(adminId, "reviews");
  const [r] = await db()`update cx.reviews set status = ${status}, moderated_by = ${adminId}, moderation_note = ${note || null}
    where id = ${reviewId} returning id`;
  if (!r) throw new AppError("NOT_FOUND", 404);
  await audit(adminId, `review.${status}`, "review", reviewId, { note });
}

// ── Paiements, remboursements, versements ─────────────────────────────
export async function processRefund(adminId: string, refundId: string, success: boolean, reference: string) {
  try {
    await db()`select cx.process_refund(${refundId}, ${adminId}, ${success}, ${reference})`;
  } catch (e) {
    throw toAppError(e);
  }
  await audit(adminId, success ? "refund.processed" : "refund.failed", "refund", refundId, { reference });
}

export const settlementSchema = z.object({
  ownerId: z.string().uuid(),
  direction: z.enum(["to_owner", "from_owner"]),
  method: z.enum(["wave", "orange_money", "bank_transfer", "cash", "offset"]),
  reference: z.string().trim().min(3).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z.array(z.object({ bookingId: z.string().uuid(), amount: z.coerce.number().int().positive() })).min(1),
  note: z.string().trim().max(500).optional(),
});

export async function recordSettlement(adminId: string, s: z.infer<typeof settlementSchema>) {
  try {
    const [r] = await db()`select cx.record_settlement(${adminId}, ${s.ownerId}, ${s.direction}, ${s.method}, ${s.reference}, ${s.date}::date,
      ${db().json(s.items.map((i) => ({ booking_id: i.bookingId, amount: i.amount })) as never)}, ${s.note ?? null}) as id`;
    return r.id as string;
  } catch (e) {
    throw toAppError(e);
  }
}

export async function ownersBalances() {
  return db()`
    select u.id, u.full_name, u.company_name, u.phone, u.owner_type,
      coalesce(sum(l.balance) filter (where l.eligible and l.balance > 0), 0)::int as available,
      coalesce(-sum(l.balance) filter (where l.eligible and l.balance < 0), 0)::int as commission_due,
      coalesce(sum(l.owner_net) filter (where not l.eligible), 0)::int as upcoming,
      coalesce(sum(l.commission_amount), 0)::int as commissions
    from cx.users u join cx.owner_ledger l on l.owner_id = u.id
    group by u.id having count(*) > 0
    order by available desc, commission_due desc`;
}

export async function ownerLedger(ownerId: string) {
  return db()`select l.*, v.title as vehicle_title from cx.owner_ledger l join cx.vehicles v on v.id = l.vehicle_id
    where l.owner_id = ${ownerId} order by l.start_at desc`;
}

export async function settlementsFor(ownerId?: string) {
  const sql = db();
  return sql`select s.*, u.full_name, u.company_name, a.full_name as admin_name,
      (select json_agg(json_build_object('booking_id', i.booking_id, 'amount', i.amount, 'reference', b.reference))
         from cx.settlement_items i join cx.bookings b on b.id = i.booking_id where i.settlement_id = s.id) as items
    from cx.settlements s join cx.users u on u.id = s.owner_id join cx.users a on a.id = s.created_by
    ${ownerId ? sql`where s.owner_id = ${ownerId}` : sql``}
    order by s.created_at desc limit 200`;
}

// ── Paramètres ─────────────────────────────────────────────────────────
export const commissionSettingsSchema = z.object({
  rate: z.coerce.number().min(0).max(0.5),
  include_delivery: z.boolean(),
  include_insurance: z.boolean(),
  include_security_deposit: z.boolean(),
});
export const depositSettingsSchema = z.object({
  enabled: z.boolean(),
  percent: z.coerce.number().int().min(5).max(100),
  min_amount: z.coerce.number().int().min(0),
  balance_due: z.enum(["at_pickup", "before_pickup"]),
});
export const bookingSettingsSchema = z.object({
  hold_minutes: z.coerce.number().int().min(10).max(240),
  min_lead_hours: z.coerce.number().int().min(0).max(72),
  max_advance_days: z.coerce.number().int().min(7).max(730),
  max_pending_per_client: z.coerce.number().int().min(1).max(10),
  max_cash_unpaid_per_client: z.coerce.number().int().min(0).max(10),
  cash_enabled: z.boolean(),
  auto_complete_hours: z.coerce.number().int().min(1).max(168),
});
export const platformSettingsSchema = z.object({
  support_email: z.string().trim().max(120),
  support_phone: z.string().trim().max(40),
  support_whatsapp: z.string().trim().max(40),
  legal_name: z.string().trim().max(160),
  ninea: z.string().trim().max(40),
  rccm: z.string().trim().max(60),
  address: z.string().trim().max(200),
});

export async function getSettings() {
  const rows = await db()`select key, value from cx.settings`;
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, Record<string, unknown>>;
}

export async function updateSetting(adminId: string, key: "commission" | "deposit" | "booking" | "platform" | "home", value: object) {
  await assertAdmin(adminId, "settings");
  const [old] = await db()`select value from cx.settings where key = ${key}`;
  await db()`insert into cx.settings(key, value, updated_by, updated_at) values (${key}, ${db().json(value as never)}, ${adminId}, now())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await audit(adminId, "settings.update", "settings", key, { before: old?.value ?? null, after: value });
}

export const policySchema = z.object({
  rules: z.array(z.object({ min_hours: z.coerce.number().min(0).max(2000), refund_pct: z.coerce.number().int().min(0).max(100) })).min(1).max(6),
  active: z.boolean(),
});

export async function updatePolicy(adminId: string, slug: string, p: z.infer<typeof policySchema>) {
  await assertAdmin(adminId, "settings");
  const rules = [...p.rules].sort((a, b) => b.min_hours - a.min_hours);
  if (rules[rules.length - 1].min_hours !== 0) rules.push({ min_hours: 0, refund_pct: 0 });
  await db()`update cx.cancellation_policies set rules = ${db().json(rules as never)}, active = ${p.active}, updated_at = now() where slug = ${slug}`;
  await audit(adminId, "policy.update", "cancellation_policy", slug, { rules, active: p.active });
}

export const partnerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  contractReference: z.string().trim().max(120).optional().nullable(),
  contractConfirmed: z.boolean(),
  dailyPremium: z.coerce.number().int().min(0),
  coverageSummary: z.string().trim().max(2000).optional().nullable(),
  active: z.boolean(),
});

export async function savePartner(adminId: string, id: number | null, p: z.infer<typeof partnerSchema>) {
  await assertAdmin(adminId, "settings");
  // Une offre ne peut être active qu'avec un contrat référencé ET confirmé par le partenaire.
  if (p.active && (!p.contractConfirmed || !p.contractReference)) throw new AppError("PARTNER_CONTRACT_REQUIRED");
  const values = {
    name: p.name, contract_reference: p.contractReference || null, contract_confirmed: p.contractConfirmed,
    confirmed_at: p.contractConfirmed ? new Date() : null, daily_premium: p.dailyPremium,
    coverage_summary: p.coverageSummary || null, active: p.active,
  };
  const sql = db();
  const [r] = id
    ? await sql`update cx.insurance_partners set ${sql(values as never)} where id = ${id} returning id`
    : await sql`insert into cx.insurance_partners ${sql(values as never)} returning id`;
  await audit(adminId, id ? "partner.update" : "partner.create", "insurance_partner", String(r.id), values);
  return r.id as number;
}

// ── Administrateurs ────────────────────────────────────────────────────
export async function setAdmin(adminId: string, userId: string, input: { isSuper: boolean; permissions: AdminPermission[] } | null) {
  await assertAdmin(adminId, "admins");
  if (adminId === userId) throw new AppError("SELF_ACTION");
  const sql = db();
  const [actor] = await sql`select is_super from cx.admin_members where user_id = ${adminId}`;
  if (input?.isSuper && !actor?.is_super) throw new AppError("FORBIDDEN", 403);
  const [target] = await sql`select is_super from cx.admin_members where user_id = ${userId}`;
  if (target?.is_super && !actor?.is_super) throw new AppError("FORBIDDEN", 403);
  if (!input) {
    if (target?.is_super) {
      const [{ n }] = await sql`select count(*)::int as n from cx.admin_members where is_super`;
      if (n <= 1) throw new AppError("LAST_SUPER_ADMIN");
    }
    await sql`delete from cx.admin_members where user_id = ${userId}`;
  } else {
    const perms = input.permissions.filter((p) => (ADMIN_PERMISSIONS as readonly string[]).includes(p));
    await sql`insert into cx.admin_members(user_id, is_super, permissions, created_by) values (${userId}, ${input.isSuper}, ${perms}, ${adminId})
      on conflict (user_id) do update set is_super = excluded.is_super, permissions = excluded.permissions`;
  }
  await audit(adminId, input ? "admin.set" : "admin.remove", "user", userId, input || {});
}
