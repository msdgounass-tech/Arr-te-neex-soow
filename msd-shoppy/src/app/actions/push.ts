"use server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";

const sub = z.object({ endpoint: z.string().url().startsWith("https://").max(1000), p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) });

export async function savePushAction(input: unknown): Promise<ActionResult> {
  const p = sub.safeParse(input);
  if (!p.success) return { ok: false, error: "Cet appareil ne prend pas en charge les notifications." };
  const { error } = await (await supabaseServer()).rpc("save_push_subscription", { p_endpoint: p.data.endpoint, p_p256dh: p.data.p256dh, p_auth: p.data.auth });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true, message: "Notifications activées sur cet appareil." };
}
export async function removePushAction(endpoint: string): Promise<ActionResult> {
  const { error } = await (await supabaseServer()).rpc("remove_push_subscription", { p_endpoint: String(endpoint).slice(0, 1000) });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true, message: "Notifications désactivées sur cet appareil." };
}
