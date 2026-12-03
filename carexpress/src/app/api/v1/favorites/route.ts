import { api, apiUser } from "@/server/http";
import { favorites } from "@/server/services/social";

export const runtime = "nodejs";

/** GET /api/v1/favorites — annonces favorites. */
export const GET = api(async (req) => ({ items: await favorites((await apiUser(req)).id) }));
