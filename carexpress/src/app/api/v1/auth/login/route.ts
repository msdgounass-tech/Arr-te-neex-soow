import { api, apiIp, publicUser, readJson, rateLimit } from "@/server/http";
import * as auth from "@/server/services/auth";

export const runtime = "nodejs";

/** POST /api/v1/auth/login — { identifier, password } → { token, user }. Jeton à envoyer en « Authorization: Bearer ». */
export const POST = api(async (req) => {
  const ip = apiIp(req);
  await rateLimit(`login:${ip}`, 20, 600);
  const userId = await auth.login(auth.loginSchema.parse(await readJson(req)));
  const token = await auth.createSession(userId, "mobile", req.headers.get("user-agent"), ip);
  return { token, user: publicUser((await auth.getUserById(userId))!) };
});
