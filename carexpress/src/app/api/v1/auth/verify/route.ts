import { z } from "zod";
import { api, apiUser, publicUser, readJson } from "@/server/http";
import * as auth from "@/server/services/auth";

export const runtime = "nodejs";

/** POST /api/v1/auth/verify — { purpose, code } → utilisateur mis à jour. */
export const POST = api(async (req) => {
  const u = await apiUser(req);
  const b = z.object({ purpose: z.enum(["email", "phone"]), code: z.string().trim().regex(/^\d{6}$/, "CODE_INVALID") }).parse(await readJson(req));
  await auth.verifyCode(u.id, b.purpose, b.code);
  return { user: publicUser((await auth.getUserById(u.id))!) };
});
