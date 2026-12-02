import { z } from "zod";

/** Numéro sénégalais → E.164 (+221XXXXXXXXX). Accepte « 77 123 45 67 », « 0022177… », « +221 77… ». */
export function normalizeSenegalPhone(input: string): string | null {
  let d = input.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 9) d = "221" + d;
  if (!/^221(7[05678]|3[03])\d{7}$/.test(d)) return null;
  return "+" + d;
}

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizeSenegalPhone(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "INVALID_PHONE" });
      return z.NEVER;
    }
    return n;
  });

export const passwordSchema = z
  .string()
  .min(10, "PASSWORD_TOO_SHORT")
  .max(200)
  .refine((p) => /[a-zA-Z]/.test(p) && /\d/.test(p), "PASSWORD_TOO_WEAK");

export const emailSchema = z.string().trim().toLowerCase().email("INVALID_EMAIL").max(200);
export const localeSchema = z.enum(["fr", "en", "wo"]);
export const uuidSchema = z.string().uuid();
