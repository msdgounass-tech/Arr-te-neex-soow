"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";

// Annonces de l'accueil : l'accès est réservé à l'administration par les règles de la base (RLS).
const schema = z.object({
  title: z.string().trim().min(3, "Titre trop court.").max(60), subtitle: z.string().trim().max(120).default(""),
  href: z.string().trim().regex(/^\//, "Le lien doit commencer par / (ex. /explorer?tri=popular)").max(200), emoji: z.string().trim().max(8).default(""),
});
const done = () => { revalidatePath("/"); revalidatePath("/admin/annonces"); };

export async function createAnnouncementAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const p = schema.safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Annonce invalide." };
  const sb = await supabaseServer();
  const { count } = await sb.from("home_announcements").select("id", { count: "exact", head: true });
  const { error } = await sb.from("home_announcements").insert({ ...p.data, position: (count ?? 0) + 1 });
  if (error) return { ok: false, error: friendlyError(error) };
  done(); return { ok: true, message: "Annonce publiée sur l'accueil." };
}
export async function toggleAnnouncementAction(id: string, active: boolean): Promise<ActionResult> {
  const sb = await supabaseServer();
  const { error } = await sb.from("home_announcements").update({ active }).eq("id", id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(); return { ok: true, message: active ? "Annonce affichée." : "Annonce masquée." };
}
export async function deleteAnnouncementAction(id: string): Promise<ActionResult> {
  const sb = await supabaseServer();
  const { error } = await sb.from("home_announcements").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(); return { ok: true, message: "Annonce supprimée." };
}
