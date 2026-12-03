import { z } from "zod";
import { api, apiIp, readJson, rateLimit } from "@/server/http";
import * as auth from "@/server/services/auth";
import { passwordSchema } from "@/server/validation";

export const runtime = "nodejs";

const schema = z.union([
  z.object({ identifier: z.string().trim().min(3).max(200) }).strict(),
  z.object({ identifier: z.string().trim().min(3).max(200), code: z.string().trim().regex(/^\d{6}$/, "CODE_INVALID"), password: z.string() }),
]);

/**
 * POST /api/v1/auth/password-reset
 *  - { identifier } : envoie un code (réponse identique que le compte existe ou non) ;
 *  - { identifier, code, password } : définit le nouveau mot de passe et révoque les sessions.
 */
export const POST = api(async (req) => {
  const b = schema.parse(await readJson(req));
  const ip = apiIp(req);
  if (!("code" in b)) {
    await rateLimit(`reset:${ip}`, 10, 3600);
    const r = await auth.requestPasswordReset(b.identifier);
    return { sent: true, devCode: "devCode" in r ? (r.devCode as string | undefined) : undefined };
  }
  await rateLimit(`reset-confirm:${ip}`, 20, 3600);
  await auth.resetPassword(b.identifier, b.code, passwordSchema.parse(b.password));
  return { ok: true };
});
