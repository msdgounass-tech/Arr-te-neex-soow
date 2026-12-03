import { cookies, headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { env } from "./env";
import { AppError } from "./errors";
import { dbConfigured } from "./db";
import { SESSION_DAYS, userFromToken, type SessionUser } from "./services/auth";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, type Locale } from "@/i18n";
import type { AdminPermission } from "./services/admin";

export const SESSION_COOKIE = "cx_session";

/** Jeton de session : cookie httpOnly (web) ou en-tête Authorization: Bearer (applications mobiles). */
export async function sessionToken(): Promise<string | null> {
  const h = await headers();
  const auth = h.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim();
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

export const currentUser = cache(async (): Promise<SessionUser | null> => {
  if (!dbConfigured()) return null;
  try {
    return await userFromToken(await sessionToken());
  } catch (e) {
    unstable_rethrow(e); // signaux internes de Next (rendu dynamique, redirection) : ne pas les avaler
    console.error("[session]", e);
    return null;
  }
});

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || null;
}

export async function userAgent() {
  return (await headers()).get("user-agent");
}

// ── Gardes (pages) : redirigent vers la connexion ──────────────────────
/** Chemin demandé (posé par le middleware) : sert de destination de retour après connexion. */
export async function requestPath() {
  return (await headers()).get("x-cx-path") || null;
}

export async function requireUserPage(next?: string) {
  const u = await currentUser();
  if (!u) redirect(`/connexion?suite=${encodeURIComponent((await requestPath()) || next || "/")}`);
  return u;
}

export async function requireOwnerPage(next?: string) {
  const u = await requireUserPage(next);
  if (!u.isOwner) redirect("/proprietaire/activer");
  return u;
}

export async function requireAdminPage(permission?: AdminPermission) {
  const u = await requireUserPage();
  if (!u.admin) redirect("/");
  if (permission && !u.admin.isSuper && !u.admin.permissions.includes(permission)) redirect("/admin?refus=1");
  return u;
}

// ── Gardes (actions / API) : lèvent une erreur ─────────────────────────
export async function requireUser() {
  const u = await currentUser();
  if (!u) throw new AppError("UNAUTHENTICATED", 401);
  return u;
}
export async function requireOwner() {
  const u = await requireUser();
  if (!u.isOwner) throw new AppError("OWNER_REQUIRED", 403);
  return u;
}
export async function requireAdmin(permission: AdminPermission) {
  const u = await requireUser();
  if (!u.admin || (!u.admin.isSuper && !u.admin.permissions.includes(permission))) throw new AppError("FORBIDDEN", 403);
  return u;
}
export const hasPerm = (u: SessionUser | null, p: AdminPermission) => !!u?.admin && (u.admin.isSuper || u.admin.permissions.includes(p));

// ── Langue ─────────────────────────────────────────────────────────────
export const currentLocale = cache(async (): Promise<Locale> => {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(c)) return c;
  const u = await currentUser();
  if (u) return u.locale;
  const accept = (await headers()).get("accept-language") || "";
  if (/^en\b/i.test(accept)) return "en";
  if (/\bwo\b/i.test(accept)) return "wo";
  return DEFAULT_LOCALE;
});
