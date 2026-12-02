"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { runAction, rateLimit } from "@/server/http";
import { clientIp, currentLocale, requireUser, setSessionCookie, userAgent } from "@/server/session";
import * as auth from "@/server/services/auth";
import { passwordSchema } from "@/server/validation";
import { AppError } from "@/server/errors";
import { safeNext } from "@/lib/safe-next";

export async function loginAction(input: { identifier: string; password: string; next?: string }) {
  const r = await runAction(async () => {
    const ip = (await clientIp()) || "local";
    await rateLimit(`login:${ip}`, 20, 600);
    const data = auth.loginSchema.parse(input);
    const userId = await auth.login(data);
    await setSessionCookie(await auth.createSession(userId, "web", await userAgent(), ip));
    const u = await auth.getUserById(userId);
    return { verified: !!u?.emailVerified && !!u?.phoneVerified };
  });
  if (!r.ok) return r;
  const next = safeNext(input.next);
  redirect(r.data!.verified ? next : `/verification?suite=${encodeURIComponent(next)}`);
}

export async function signupAction(input: Record<string, unknown> & { next?: string; acceptTerms?: boolean }) {
  const r = await runAction(async () => {
    if (!input.acceptTerms) throw new AppError("TERMS_REQUIRED");
    const ip = (await clientIp()) || "local";
    await rateLimit(`signup:${ip}`, 10, 3600);
    const data = auth.registerSchema.parse({ ...input, locale: await currentLocale() });
    const userId = await auth.register(data);
    await setSessionCookie(await auth.createSession(userId, "web", await userAgent(), ip));
    return userId;
  });
  if (!r.ok) return r;
  redirect(`/verification?suite=${encodeURIComponent(safeNext(input.next, input.asOwner ? "/proprietaire" : "/"))}`);
}

export async function sendCodeAction(purpose: "email" | "phone") {
  return runAction(async () => {
    const u = await requireUser();
    if (purpose === "email" && u.emailVerified) throw new AppError("ALREADY_VERIFIED");
    if (purpose === "phone" && u.phoneVerified) throw new AppError("ALREADY_VERIFIED");
    return auth.issueCode(u.id, purpose);
  });
}

export async function verifyCodeAction(purpose: "email" | "phone", code: string) {
  return runAction(async () => {
    const u = await requireUser();
    await auth.verifyCode(u.id, purpose, z.string().trim().regex(/^\d{6}$/, "CODE_INVALID").parse(code));
    return true;
  });
}

export async function requestResetAction(identifier: string) {
  return runAction(async () => {
    const ip = (await clientIp()) || "local";
    await rateLimit(`reset:${ip}`, 10, 3600);
    const r = await auth.requestPasswordReset(z.string().trim().min(3).max(200).parse(identifier));
    // Ne révèle jamais si le compte existe : seul le code de dev (hors production) est renvoyé.
    return { devCode: "devCode" in r ? (r.devCode as string | undefined) : undefined };
  });
}

export async function resetPasswordAction(input: { identifier: string; code: string; password: string }) {
  return runAction(async () => {
    const ip = (await clientIp()) || "local";
    await rateLimit(`reset-confirm:${ip}`, 20, 3600);
    await auth.resetPassword(input.identifier.trim(), input.code.trim(), passwordSchema.parse(input.password));
    return true;
  });
}
