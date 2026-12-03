import { z } from "zod";
import { api, apiUser, readJson } from "@/server/http";
import { markNotificationsRead, notifications } from "@/server/services/social";

export const runtime = "nodejs";

/** GET /api/v1/notifications — 50 dernières notifications. */
export const GET = api(async (req) => ({ items: await notifications((await apiUser(req)).id) }));

/** POST /api/v1/notifications — { id? } : marque une notification (ou toutes) comme lue(s). */
export const POST = api(async (req) => {
  const u = await apiUser(req);
  const b = z.object({ id: z.string().uuid().optional() }).parse(await readJson(req).catch(() => ({})));
  await markNotificationsRead(u.id, b.id);
  return { ok: true };
});
