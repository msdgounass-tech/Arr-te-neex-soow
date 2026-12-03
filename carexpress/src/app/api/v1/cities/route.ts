import { api } from "@/server/http";
import { listCities } from "@/server/services/vehicles";

export const runtime = "nodejs";

/** GET /api/v1/cities — villes et quartiers desservis. */
export const GET = api(async () => ({ cities: await listCities() }));
