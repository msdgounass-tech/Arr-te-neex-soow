import { NextResponse } from "next/server";
import { flushPush, pushKeyOk } from "@/lib/push";

// Appelé par la base (messages programmés) : envoie les notifications du téléphone en attente.
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!pushKeyOk(req.headers.get("x-shoppy-push-key"))) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  try { return NextResponse.json({ sent: await flushPush() }); }
  catch { return NextResponse.json({ error: "Envoi impossible." }, { status: 500 }); }
}
