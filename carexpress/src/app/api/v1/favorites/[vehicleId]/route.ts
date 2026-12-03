import { z } from "zod";
import { api, apiUser } from "@/server/http";
import { toggleFavorite } from "@/server/services/social";

export const runtime = "nodejs";

/** POST /api/v1/favorites/{vehicleId} — ajoute ou retire des favoris → { favorite: boolean }. */
export const POST = api(async (req, p) => {
  const u = await apiUser(req);
  return { favorite: await toggleFavorite(u.id, z.string().uuid().parse(p.vehicleId)) };
});
