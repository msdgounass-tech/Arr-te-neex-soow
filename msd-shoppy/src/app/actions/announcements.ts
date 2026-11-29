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

export async function updateAnnouncementAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = String(form.get("id") ?? "");
  const p = schema.safeParse(Object.fromEntries([...form].filter(([k]) => k !== "id")));
  if (!z.uuid().safeParse(id).success || !p.success) return { ok: false, error: p.success ? "Annonce introuvable." : p.error.issues[0]?.message ?? "Annonce invalide." };
  const sb = await supabaseServer();
  const { error } = await sb.from("home_announcements").update(p.data).eq("id", id);
  if (error) return { ok: false, error: friendlyError(error) };
  done(); return { ok: true, message: "Annonce modifiée." };
}

/** Change l'ordre de défilement : échange la position avec l'annonce voisine. */
export async function moveAnnouncementAction(id: string, dir: -1 | 1): Promise<ActionResult> {
  const sb = await supabaseServer();
  const { data } = await sb.from("home_announcements").select("id, position").order("position").order("created_at");
  const list = (data ?? []).map((a, k) => ({ ...a, position: k + 1 }));
  const k = list.findIndex((a) => a.id === id); const j = k + dir;
  if (k < 0 || j < 0 || j >= list.length) return { ok: true };
  [list[k], list[j]] = [list[j], list[k]];
  for (const [n, a] of list.entries()) {
    const { error } = await sb.from("home_announcements").update({ position: n + 1 }).eq("id", a.id);
    if (error) return { ok: false, error: friendlyError(error) };
  }
  done(); return { ok: true, message: "Ordre modifié." };
}
