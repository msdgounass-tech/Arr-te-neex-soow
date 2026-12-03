import { z } from "zod";
import { api, apiUser } from "@/server/http";
import { AppError } from "@/server/errors";
import { bookingDetail } from "@/server/services/bookings";

export const runtime = "nodejs";

/** GET /api/v1/bookings/{id} — détail (client ou propriétaire de la réservation). */
export const GET = api(async (req, p) => {
  const u = await apiUser(req);
  const id = z.string().uuid().safeParse(p.id);
  if (!id.success) throw new AppError("NOT_FOUND", 404);
  const asClient = await bookingDetail(id.data, { id: u.id, role: "client" }).catch(() => null);
  const b = asClient || (u.isOwner ? await bookingDetail(id.data, { id: u.id, role: "owner" }).catch(() => null) : null);
  if (!b) throw new AppError("NOT_FOUND", 404);
  return b;
});
