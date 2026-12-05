"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer, supabaseServerGuest } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { imageSize } from "@/lib/image-meta";
import { flushPush } from "@/lib/push";

// Contrôle de l'administration : jours offerts, messages aux utilisateurs, niches de l'accueil.
// Chaque fonction de la base revérifie le rôle d'administrateur (admin_guard ou règles d'accès).

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

// ───────── Jours offerts ─────────
const gift = z.object({ shop: uuid, plan: z.enum(["starter", "pro", "business"]), days: z.coerce.number().int().min(1, "Au moins 1 jour.").max(365, "365 jours au plus."),
  note: z.string().trim().max(200).optional() });
export async function giftDaysAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const p = gift.safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Formulaire invalide." };
  const { error } = await (await supabaseServer()).rpc("admin_gift_days", { p_shop: p.data.shop, p_plan: p.data.plan, p_days: p.data.days, p_note: p.data.note || null });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin/boutiques");
  return { ok: true, message: `${p.data.days} jour${p.data.days > 1 ? "s" : ""} offert${p.data.days > 1 ? "s" : ""}. Le vendeur est prévenu.` };
}

// ───────── Messages aux utilisateurs ─────────
const broadcast = z.object({
  title: z.string().trim().min(3, "Titre trop court.").max(80), body: z.string().trim().min(3, "Message trop court.").max(300),
  href: z.string().trim().max(200).refine((v) => !v || /^\/[^/]/.test(v), "Le lien doit être une page du site, ex. /ventes-flash").optional(),
  audience: z.enum(["all", "buyers", "sellers"]), kind: z.enum(["promo", "service"]), push: z.string().optional(),
  when: z.string().trim().optional(),
});
export async function createBroadcastAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const p = broadcast.safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Message invalide." };
  // La date saisie est l'heure de Dakar (UTC+0).
  const at = p.data.when ? new Date(`${p.data.when}:00Z`) : null;
  if (at && Number.isNaN(at.getTime())) return { ok: false, error: "Date d'envoi invalide." };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("admin_create_broadcast", { p_title: p.data.title, p_body: p.data.body, p_href: p.data.href || null,
    p_audience: p.data.audience, p_promotional: p.data.kind === "promo", p_push: p.data.push === "on", p_scheduled_at: at && at > new Date() ? at.toISOString() : null });
  if (error) return { ok: false, error: friendlyError(error) };
  let pushed = 0;
  if (!(at && at > new Date()) && p.data.push === "on") { try { pushed = await flushPush(); } catch { /* repris par la tâche planifiée */ } }
  revalidatePath("/admin/messages"); revalidatePath("/notifications");
  return { ok: true, message: at && at > new Date() ? "Message programmé." : `Message envoyé${pushed ? ` (${pushed} téléphone${pushed > 1 ? "s" : ""})` : ""}.` };
}
export async function cancelBroadcastAction(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "Message introuvable." };
  const { error } = await (await supabaseServer()).rpc("admin_cancel_broadcast", { p_id: id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin/messages");
  return { ok: true, message: "Envoi programmé annulé." };
}

// ───────── Niches de l'accueil ─────────
const niche = z.object({
  id: z.string().optional(), label: z.string().trim().min(2, "Nom trop court.").max(40),
  target_type: z.enum(["trending", "domain", "category", "link"]), target_value: z.string().trim().max(200).optional(),
  image_url: z.string().trim().max(500).optional(),
});
export async function saveNicheAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const p = niche.safeParse(Object.fromEntries([...form].filter(([, v]) => typeof v === "string")));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Niche invalide." };
  const d = p.data;
  if (d.target_type === "link" && !/^\/[^/]/.test(d.target_value ?? "")) return { ok: false, error: "Le lien doit être une page du site, ex. /petites-annonces" };
  if ((d.target_type === "domain" || d.target_type === "category") && !d.target_value) return { ok: false, error: "Choisissez la destination." };
  const sb = await supabaseServer();
  let image = d.image_url || "";
  const file = form.get("image");
  if (file instanceof File && file.size > 0) {
    if (file.size > 2 * 1024 * 1024) return { ok: false, error: "Image trop lourde (2 Mo maximum)." };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const meta = imageSize(bytes);
    if (!meta) return { ok: false, error: "Image non prise en charge : JPEG, PNG ou WebP." };
    const path = `site/niches/${randomUUID()}.${meta.type === "jpeg" ? "jpg" : meta.type}`;
    // Les envois vers « media » exigent la clé serveur (règle restrictive media_server_only_insert).
    const srv = await supabaseServerGuest();
    const { error: up } = await srv.storage.from("media").upload(path, bytes, { contentType: `image/${meta.type}`, cacheControl: "31536000", upsert: false });
    if (up) return { ok: false, error: "L'envoi de l'image a échoué." };
    image = sb.storage.from("media").getPublicUrl(path).data.publicUrl;
  }
  if (!/^(\/images\/|https:\/\/)/.test(image)) return { ok: false, error: "Ajoutez une image." };
  const row = { label: d.label, target_type: d.target_type, target_value: d.target_type === "trending" ? null : d.target_value, image_url: image, updated_at: new Date().toISOString() };
  const { error } = d.id && uuid.safeParse(d.id).success
    ? await sb.from("home_niches").update(row).eq("id", d.id)
    : await sb.from("home_niches").insert({ ...row, key: `n-${randomUUID().slice(0, 8)}`, position: 100 });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/"); revalidatePath("/recherche"); revalidatePath("/admin/accueil");
  return { ok: true, message: d.id ? "Niche mise à jour." : "Niche ajoutée à l'accueil." };
}
export async function toggleNicheAction(id: string, active: boolean): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "Niche introuvable." };
  const { error } = await (await supabaseServer()).from("home_niches").update({ active, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/"); revalidatePath("/recherche"); revalidatePath("/admin/accueil");
  return { ok: true, message: active ? "Niche affichée." : "Niche masquée." };
}
export async function moveNicheAction(id: string, dir: -1 | 1): Promise<ActionResult> {
  const sb = await supabaseServer();
  const { data } = await sb.from("home_niches").select("id, position").order("position").order("label");
  const list = (data ?? []) as { id: string; position: number }[];
  const i = list.findIndex((n) => n.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  for (const [k, n] of list.entries()) if (n.position !== k + 1) await sb.from("home_niches").update({ position: k + 1 }).eq("id", n.id);
  revalidatePath("/"); revalidatePath("/admin/accueil");
  return { ok: true };
}
