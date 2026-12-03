import { z } from "zod";
import { api, apiUser, readJson } from "@/server/http";
import { cancelBooking } from "@/server/services/bookings";

export const runtime = "nodejs";

/**
 * POST /api/v1/bookings/{id}/cancel — { reason, as?: "client" | "owner" }.
 * Remboursement calculé côté serveur selon la politique figée dans la réservation.
 */
export const POST = api(async (req, p) => {
  const u = await apiUser(req);
  const b = z.object({ reason: z.string().trim().min(3).max(500), as: z.enum(["client", "owner"]).default("client") }).parse(await readJson(req));
  return cancelBooking(z.string().uuid().parse(p.id), u.id, b.as, b.reason);
});
