import { api, apiUser } from "@/server/http";
import * as auth from "@/server/services/auth";

export const runtime = "nodejs";

/** POST /api/v1/auth/logout — révoque le jeton utilisé. */
export const POST = api(async (req) => {
  await apiUser(req);
  await auth.revokeSession(/^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") || "")![1]);
  return { ok: true };
});
