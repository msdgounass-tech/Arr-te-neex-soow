"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isLocale, LOCALE_COOKIE } from "@/i18n";
import { clearSessionCookie, currentUser, sessionToken } from "@/server/session";
import { revokeSession } from "@/server/services/auth";
import { db } from "@/server/db";
import { runAction } from "@/server/http";
import { requireUser } from "@/server/session";
import { toggleFavorite, markNotificationsRead, openConversation, createReport, reportSchema } from "@/server/services/social";
import { revalidatePath } from "next/cache";

export async function setLocaleAction(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  const u = await currentUser();
  if (u) await db()`update cx.users set locale = ${locale} where id = ${u.id}`;
}

export async function logoutAction() {
  const token = await sessionToken();
  if (token) await revokeSession(token);
  await clearSessionCookie();
  redirect("/");
}

export async function toggleFavoriteAction(vehicleId: string) {
  return runAction(async () => {
    const u = await requireUser();
    const on = await toggleFavorite(u.id, vehicleId);
    revalidatePath("/compte/favoris");
    return on;
  });
}

export async function markNotificationsReadAction(id?: string) {
  return runAction(async () => {
    const u = await requireUser();
    await markNotificationsRead(u.id, id);
    revalidatePath("/", "layout");
  });
}

export async function contactOwnerAction(vehicleId: string) {
  const u = await currentUser();
  if (!u) redirect(`/connexion?suite=${encodeURIComponent(`/voitures/${vehicleId}`)}`);
  const id = await openConversation(u.id, vehicleId);
  redirect(`/compte/messages/${id}`);
}

export async function reportAction(input: { targetType: string; targetId: string; reason: string; details?: string }) {
  return runAction(async () => {
    const u = await requireUser();
    await createReport(u.id, reportSchema.parse(input));
    return true;
  });
}
