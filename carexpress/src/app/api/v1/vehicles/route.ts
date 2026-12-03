import { api } from "@/server/http";
import { searchSchema, searchVehicles } from "@/server/services/vehicles";

export const runtime = "nodejs";

/**
 * GET /api/v1/vehicles — recherche (mêmes paramètres que /voitures : city, start, end, category, mode,
 * minPrice, maxPrice, transmission, seats, delivery, available, q, lat, lng, radius, sort, page, perPage).
 * Photo : /api/v1/files/photo/{photoId}.
 */
export const GET = api(async (req) => {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  return searchVehicles(searchSchema.parse(params));
}, { limit: 120, windowSec: 60, bucket: "search" });
