import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServerGuest } from "@/lib/supabase/server";

export const runtime = "nodejs";
const body = z.object({ ids: z.array(z.string().uuid()).min(1).max(12), kind: z.enum(["view", "click"]) });

/** Comptage des affichages et clics des campagnes sponsorisées : aucune donnée personnelle, clé serveur exigée par la base. */
export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });
  const sb = await supabaseServerGuest();
  const { error } = await sb.rpc("campaign_hit", { p_campaigns: parsed.data.kind === "click" ? parsed.data.ids.slice(0, 1) : parsed.data.ids, p_kind: parsed.data.kind });
  return NextResponse.json({ ok: !error }, { status: error ? 400 : 200 });
}
