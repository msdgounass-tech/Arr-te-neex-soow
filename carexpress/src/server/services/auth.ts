import { z } from "zod";
import { db, type Sql } from "../db";
import { env } from "../env";
import { AppError } from "../errors";
import { hashPassword, newToken, sha256, sixDigitCode, verifyPassword } from "../crypto";
import { emailSchema, localeSchema, normalizeSenegalPhone, passwordSchema, phoneSchema } from "../validation";
import { sendEmail, sendSms } from "../messaging";
import { tr, type Locale } from "@/i18n";

export const SESSION_DAYS = 30;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const CODE_MINUTES = 10;

export type SessionUser = {
  id: string;
  email: string;
  phone: string;
  fullName: string;
  locale: Locale;
  emailVerified: boolean;
  phoneVerified: boolean;
  isOwner: boolean;
  ownerType: "individual" | "agency" | "company" | null;
  companyName: string | null;
  status: "active" | "suspended" | "deleted";
  birthDate: string | null;
  cityId: number | null;
  admin: { isSuper: boolean; permissions: string[] } | null;
};

type UserRow = {
  id: string; email: string; phone: string; full_name: string; locale: Locale;
  email_verified_at: Date | null; phone_verified_at: Date | null; is_owner: boolean;
  owner_type: SessionUser["ownerType"]; company_name: string | null; status: SessionUser["status"];
  birth_date: string | null; city_id: number | null; is_super: boolean | null; permissions: string[] | null;
};

const toUser = (r: UserRow): SessionUser => ({
  id: r.id, email: r.email, phone: r.phone, fullName: r.full_name, locale: r.locale,
  emailVerified: !!r.email_verified_at, phoneVerified: !!r.phone_verified_at,
  isOwner: r.is_owner, ownerType: r.owner_type, companyName: r.company_name, status: r.status,
  birthDate: r.birth_date, cityId: r.city_id,
  admin: r.permissions !== null || r.is_super !== null ? { isSuper: !!r.is_super, permissions: r.permissions || [] } : null,
});

const USER_COLUMNS = (sql: Sql) => sql`
  u.id, u.email::text as email, u.phone, u.full_name, u.locale, u.email_verified_at, u.phone_verified_at,
  u.is_owner, u.owner_type, u.company_name, u.status, to_char(u.birth_date, 'YYYY-MM-DD') as birth_date, u.city_id,
  a.is_super, a.permissions`;

export async function getUserById(id: string): Promise<SessionUser | null> {
  const sql = db();
  const [r] = await sql<UserRow[]>`select ${USER_COLUMNS(sql)} from cx.users u left join cx.admin_members a on a.user_id = u.id where u.id = ${id}`;
  return r ? toUser(r) : null;
}

// ── Inscription ────────────────────────────────────────────────────────
export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "NAME_REQUIRED").max(120),
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  locale: localeSchema.default("fr"),
  asOwner: z.boolean().default(false),
  ownerType: z.enum(["individual", "agency", "company"]).optional(),
  companyName: z.string().trim().max(160).optional(),
});

export async function register(input: z.infer<typeof registerSchema>) {
  const sql = db();
  if (input.asOwner && !input.ownerType) throw new AppError("OWNER_TYPE_REQUIRED");
  if (input.asOwner && input.ownerType !== "individual" && !input.companyName) throw new AppError("COMPANY_NAME_REQUIRED");
  const hash = await hashPassword(input.password);
  try {
    const [row] = await sql`
      insert into cx.users(email, phone, password_hash, full_name, locale, is_owner, owner_type, company_name)
      values (${input.email}, ${input.phone}, ${hash}, ${input.fullName}, ${input.locale},
              ${input.asOwner}, ${input.asOwner ? input.ownerType! : null}, ${input.asOwner ? input.companyName || null : null})
      returning id`;
    return row.id as string;
  } catch (e) {
    const err = e as { code?: string; constraint_name?: string };
    if (err.code === "23505") throw new AppError(err.constraint_name?.includes("phone") ? "PHONE_TAKEN" : "EMAIL_TAKEN", 409);
    throw e;
  }
}

// ── Codes de vérification ──────────────────────────────────────────────
type Purpose = "email" | "phone" | "password_reset";

export async function issueCode(userId: string, purpose: Purpose): Promise<{ sent: string[]; devCode?: string }> {
  const sql = db();
  const [u] = await sql`select email::text as email, phone, locale, full_name from cx.users where id = ${userId}`;
  if (!u) throw new AppError("NOT_FOUND", 404);
  const [{ n }] = await sql`select count(*)::int as n from cx.verification_codes
    where user_id = ${userId} and purpose = ${purpose} and created_at > now() - interval '1 hour'`;
  if (n >= 5) throw new AppError("RATE_LIMITED", 429);

  const code = sixDigitCode();
  await sql`update cx.verification_codes set consumed_at = now() where user_id = ${userId} and purpose = ${purpose} and consumed_at is null`;
  await sql`insert into cx.verification_codes(user_id, purpose, code_hash, expires_at)
    values (${userId}, ${purpose}, ${sha256(userId + ":" + purpose + ":" + code)}, now() + make_interval(mins => ${CODE_MINUTES}))`;

  const locale = u.locale as Locale;
  const text = tr(locale, `messages.code_${purpose}`, { code, minutes: CODE_MINUTES });
  const sent: string[] = [];
  if (purpose === "email" || purpose === "password_reset") {
    const r = await sendEmail(userId, u.email, `code_${purpose}`, tr(locale, `messages.code_subject_${purpose}`), text);
    if (r === "sent") sent.push("email");
  }
  if (purpose === "phone" || purpose === "password_reset") {
    const r = await sendSms(userId, u.phone, `code_${purpose}`, text);
    if (r === "sent") sent.push("sms");
  }
  return { sent, ...(env.exposeDevCodes ? { devCode: code } : {}) };
}

export async function verifyCode(userId: string, purpose: Purpose, code: string) {
  const sql = db();
  const [row] = await sql`select id, code_hash, attempts, expires_at from cx.verification_codes
    where user_id = ${userId} and purpose = ${purpose} and consumed_at is null order by created_at desc limit 1`;
  if (!row || row.expires_at < new Date()) throw new AppError("CODE_EXPIRED");
  if (row.attempts >= 5) throw new AppError("CODE_TOO_MANY_ATTEMPTS", 429);
  if (row.code_hash !== sha256(userId + ":" + purpose + ":" + code.trim())) {
    await sql`update cx.verification_codes set attempts = attempts + 1 where id = ${row.id}`;
    throw new AppError("CODE_INVALID");
  }
  await sql`update cx.verification_codes set consumed_at = now() where id = ${row.id}`;
  if (purpose === "email") await sql`update cx.users set email_verified_at = coalesce(email_verified_at, now()) where id = ${userId}`;
  if (purpose === "phone") await sql`update cx.users set phone_verified_at = coalesce(phone_verified_at, now()) where id = ${userId}`;
}

// ── Sessions ───────────────────────────────────────────────────────────
export async function createSession(userId: string, client: "web" | "mobile", userAgent?: string | null, ip?: string | null) {
  const token = newToken();
  await db()`insert into cx.sessions(user_id, token_hash, client, user_agent, ip, expires_at)
    values (${userId}, ${sha256(token)}, ${client}, ${userAgent?.slice(0, 300) ?? null}, ${ip ?? null}, now() + make_interval(days => ${SESSION_DAYS}))`;
  return token;
}

export async function userFromToken(token: string | null | undefined): Promise<SessionUser | null> {
  if (!token || token.length < 20 || token.length > 100) return null;
  const sql = db();
  const [r] = await sql<(UserRow & { session_id: string; last_seen_at: Date })[]>`
    select ${USER_COLUMNS(sql)}, s.id as session_id, s.last_seen_at
    from cx.sessions s join cx.users u on u.id = s.user_id left join cx.admin_members a on a.user_id = u.id
    where s.token_hash = ${sha256(token)} and s.revoked_at is null and s.expires_at > now() and u.status = 'active'`;
  if (!r) return null;
  if (Date.now() - new Date(r.last_seen_at).getTime() > 10 * 60_000) {
    await sql`update cx.sessions set last_seen_at = now() where id = ${r.session_id}`;
  }
  return toUser(r);
}

export async function revokeSession(token: string) {
  await db()`update cx.sessions set revoked_at = now() where token_hash = ${sha256(token)} and revoked_at is null`;
}

export async function revokeAllSessions(userId: string, exceptToken?: string) {
  await db()`update cx.sessions set revoked_at = now() where user_id = ${userId} and revoked_at is null
    and token_hash <> ${exceptToken ? sha256(exceptToken) : ""}`;
}

// ── Connexion ──────────────────────────────────────────────────────────
export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(200),
  password: z.string().min(1).max(200),
});

async function findByIdentifier(identifier: string) {
  const phone = normalizeSenegalPhone(identifier);
  const [u] = phone
    ? await db()`select id, password_hash, status, failed_logins, locked_until from cx.users where phone = ${phone}`
    : await db()`select id, password_hash, status, failed_logins, locked_until from cx.users where email = ${identifier.toLowerCase()}`;
  return u as { id: string; password_hash: string; status: string; failed_logins: number; locked_until: Date | null } | undefined;
}

export async function login(input: z.infer<typeof loginSchema>) {
  const u = await findByIdentifier(input.identifier);
  if (!u) {
    await hashPassword(input.password); // temps de réponse constant
    throw new AppError("INVALID_CREDENTIALS", 401);
  }
  if (u.locked_until && u.locked_until > new Date()) throw new AppError("ACCOUNT_LOCKED", 429);
  const ok = await verifyPassword(input.password, u.password_hash);
  if (!ok) {
    await db()`update cx.users set failed_logins = failed_logins + 1,
      locked_until = case when failed_logins + 1 >= ${MAX_FAILED} then now() + make_interval(mins => ${LOCK_MINUTES}) else locked_until end
      where id = ${u.id}`;
    throw new AppError("INVALID_CREDENTIALS", 401);
  }
  if (u.status === "suspended") throw new AppError("ACCOUNT_SUSPENDED", 403);
  if (u.status !== "active") throw new AppError("INVALID_CREDENTIALS", 401);
  await db()`update cx.users set failed_logins = 0, locked_until = null where id = ${u.id}`;
  return u.id;
}

// ── Mot de passe ───────────────────────────────────────────────────────
export async function requestPasswordReset(identifier: string) {
  const u = await findByIdentifier(identifier);
  // Réponse identique que le compte existe ou non (pas d'énumération des comptes)
  if (!u || u.status !== "active") return {};
  return issueCode(u.id, "password_reset");
}

export async function resetPassword(identifier: string, code: string, newPassword: string) {
  const u = await findByIdentifier(identifier);
  if (!u) throw new AppError("CODE_INVALID");
  await verifyCode(u.id, "password_reset", code);
  await db()`update cx.users set password_hash = ${await hashPassword(newPassword)}, failed_logins = 0, locked_until = null where id = ${u.id}`;
  await revokeAllSessions(u.id);
}

export async function changePassword(userId: string, current: string, next: string, keepToken?: string) {
  const [u] = await db()`select password_hash from cx.users where id = ${userId}`;
  if (!u || !(await verifyPassword(current, u.password_hash))) throw new AppError("INVALID_CREDENTIALS", 401);
  await db()`update cx.users set password_hash = ${await hashPassword(next)} where id = ${userId}`;
  await revokeAllSessions(userId, keepToken);
}
