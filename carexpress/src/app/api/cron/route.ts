import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { env } from "@/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(req: Request) {
  const secret = env.cronSecret;
  if (!secret) return false;
  const given = Buffer.from((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(secret);
  return given.length === want.length && timingSafeEqual(given, want);
}

/**
 * GET /api/cron — maintenance planifiée (Vercel Cron envoie « Authorization: Bearer $CRON_SECRET »).
 * Expire les réservations non payées, démarre / clôture les locations, expire les documents,
 * termine les mises en avant et purge les données techniques périmées.
 */
export async function GET(req: Request) {
  if (!env.cronSecret) return NextResponse.json({ error: { code: "CRON_NOT_CONFIGURED" } }, { status: 503 });
  if (!authorized(req)) return NextResponse.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });
  const [r] = await db()`select cx.run_maintenance() as result`;
  return NextResponse.json({ data: r.result }, { headers: { "Cache-Control": "no-store" } });
}
