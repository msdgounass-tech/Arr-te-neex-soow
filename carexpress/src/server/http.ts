import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, toAppError } from "./errors";
import { currentLocale } from "./session";
import { tr, type Locale } from "@/i18n";
import { db } from "./db";

export type ActionResult<T = unknown> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; code: string; message: string; fields?: Record<string, string> };

function fieldErrors(e: ZodError, locale: Locale) {
  const out: Record<string, string> = {};
  for (const i of e.issues) {
    const k = i.path.join(".") || "_";
    if (!out[k]) out[k] = tr(locale, `errors.${i.message}`) !== `errors.${i.message}` ? tr(locale, `errors.${i.message}`) : tr(locale, "errors.INVALID_DATA");
  }
  return out;
}

export function errorMessage(locale: Locale, code: string, detail?: string) {
  const key = `errors.${code}`;
  const m = tr(locale, key, { detail: detail || "" });
  return m === key ? tr(locale, "errors.INTERNAL") : m;
}

/** Exécute une action serveur et renvoie un résultat sérialisable (jamais d'exception vers le client). */
export async function runAction<T>(fn: () => Promise<T>, successMessage?: string): Promise<ActionResult<T>> {
  const locale = await currentLocale();
  try {
    const data = await fn();
    return { ok: true, data, message: successMessage };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    if (e instanceof ZodError) return { ok: false, code: "INVALID_DATA", message: tr(locale, "errors.INVALID_DATA"), fields: fieldErrors(e, locale) };
    const err = toAppError(e);
    return { ok: false, code: err.code, message: errorMessage(locale, err.code, err.detail), fields: err.detail && err.code === "PUBLICATION_REQUIREMENTS" ? { _missing: err.detail } : undefined };
  }
}

/** Gestionnaire de route API v1 : JSON, erreurs normalisées, limite de débit par IP. */
export function api<T>(fn: (req: Request) => Promise<T>, opts: { limit?: number; windowSec?: number; bucket?: string } = {}) {
  return async (req: Request) => {
    const locale = await currentLocale();
    try {
      if (opts.limit) {
        const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
        const [r] = await db()`select cx.rate_limit_hit(${`${opts.bucket || new URL(req.url).pathname}:${ip}`}, ${opts.limit}, ${opts.windowSec || 60}) as ok`;
        if (!r.ok) throw new AppError("RATE_LIMITED", 429);
      }
      const data = await fn(req);
      if (data instanceof Response) return data;
      return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      if (e instanceof ZodError) {
        return NextResponse.json({ error: { code: "INVALID_DATA", message: tr(locale, "errors.INVALID_DATA"), fields: fieldErrors(e, locale) } }, { status: 400 });
      }
      const err = toAppError(e);
      return NextResponse.json({ error: { code: err.code, message: errorMessage(locale, err.code, err.detail), detail: err.detail } }, { status: err.status });
    }
  };
}

export async function readJson(req: Request) {
  try {
    return await req.json();
  } catch {
    throw new AppError("INVALID_DATA");
  }
}

/** Limite de débit pour les actions serveur sensibles (connexion, inscription…). */
export async function rateLimit(bucket: string, limit: number, windowSec: number) {
  const [r] = await db()`select cx.rate_limit_hit(${bucket}, ${limit}, ${windowSec}) as ok`;
  if (!r.ok) throw new AppError("RATE_LIMITED", 429);
}
