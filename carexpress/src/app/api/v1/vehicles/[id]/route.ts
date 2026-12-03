import { z } from "zod";
import { api } from "@/server/http";
import { AppError } from "@/server/errors";
import { getPublicVehicle } from "@/server/services/vehicles";

export const runtime = "nodejs";

/** GET /api/v1/vehicles/{id} — fiche publique d'une annonce en ligne. */
export const GET = api(async (_req, p) => {
  const id = z.string().uuid().safeParse(p.id);
  const v = id.success ? await getPublicVehicle(id.data) : null;
  if (!v) throw new AppError("NOT_FOUND", 404);
  return v;
});
