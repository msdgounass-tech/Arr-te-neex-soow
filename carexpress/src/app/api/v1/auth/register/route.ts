import { api, apiIp, publicUser, readJson, rateLimit } from "@/server/http";
import { AppError } from "@/server/errors";
import * as auth from "@/server/services/auth";

export const runtime = "nodejs";

/** POST /api/v1/auth/register — mêmes champs que l'inscription web + acceptTerms: true → { token, user }. */
export const POST = api(async (req) => {
  const body = (await readJson(req)) as Record<string, unknown>;
  if (body.acceptTerms !== true) throw new AppError("TERMS_REQUIRED");
  const ip = apiIp(req);
  await rateLimit(`signup:${ip}`, 10, 3600);
  const userId = await auth.register(auth.registerSchema.parse(body));
  const token = await auth.createSession(userId, "mobile", req.headers.get("user-agent"), ip);
  return { token, user: publicUser((await auth.getUserById(userId))!) };
});
