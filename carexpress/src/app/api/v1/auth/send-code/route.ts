import { z } from "zod";
import { api, apiUser, readJson } from "@/server/http";
import { AppError } from "@/server/errors";
import * as auth from "@/server/services/auth";

export const runtime = "nodejs";

/** POST /api/v1/auth/send-code — { purpose: "email" | "phone" } : envoie un code de vérification. */
export const POST = api(async (req) => {
  const u = await apiUser(req);
  const { purpose } = z.object({ purpose: z.enum(["email", "phone"]) }).parse(await readJson(req));
  if ((purpose === "email" && u.emailVerified) || (purpose === "phone" && u.phoneVerified)) throw new AppError("ALREADY_VERIFIED");
  return auth.issueCode(u.id, purpose);
}, { limit: 10, windowSec: 600, bucket: "send-code" });
