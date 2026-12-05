"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { supabaseServer, supabaseServerGuest } from "@/lib/supabase/server";
import { imageSize } from "@/lib/image-meta";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { CL_CATEGORIES } from "@/lib/classifieds";

// Petites annonces : chaque règle (compte, limites, contenus interdits, numéro protégé) est vérifiée en base (migration 32).
const schema = z.object({
  kind: z.enum(["demande", "offre", "loue", "cherche_location", "flash"]),
  rent_unit: z.enum(["jour", "semaine", "mois"]).optional().default("jour"),
  category: z.enum(CL_CATEGORIES.map((c) => c.value) as [string, ...string[]]),
  title: z.string().trim().min(5, "Titre trop court (5 caractères minimum).").max(80),
  body: z.string().trim().min(10, "Décrivez votre besoin en quelques mots (10 caractères minimum).").max(1500),
  region: z.string().trim().min(2, "Choisissez une région."),
  city: z.string().trim().max(60).default(""),
  budget: z.string().trim().regex(/^\d{0,9}$/, "Budget en francs CFA, sans espace.").transform((v) => (v ? Number(v) : null)),
  phone: z.string().trim().min(9, "Indiquez votre numéro."),
  terms: z.literal("on", { message: "Acceptez les règles de publication." }),
  regular_price: z.string().trim().regex(/^\d{0,9}$/, "Prix en francs CFA, sans espace.").optional().default(""),
  flash_price: z.string().trim().regex(/^\d{0,9}$/, "Prix en francs CFA, sans espace.").optional().default(""),
  hours: z.enum(["6", "12", "24", "48", "72"]).optional().default("24"),
});

export async function createClassifiedAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const p = schema.safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Annonce invalide." };
  const d = p.data;
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user || auth.user.is_anonymous) return { ok: false, error: "Connectez-vous pour publier une annonce." };
  // Photos (3 au plus) : vrai format vérifié par le serveur, nom aléatoire, dossier de l'auteur, envoi avec la clé serveur.
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 3);
  const images: string[] = [];
  if (files.length) {
    const srv = await supabaseServerGuest();
    for (const f of files) {
      if (f.size > 5 * 1024 * 1024) return { ok: false, error: "Photo trop lourde (5 Mo maximum)." };
      const bytes = new Uint8Array(await f.arrayBuffer());
      const meta = imageSize(bytes);
      if (!meta) return { ok: false, error: "Photo non prise en charge : JPEG, PNG ou WebP." };
      const path = `classifieds/${auth.user.id}/${randomUUID()}.${meta.type === "jpeg" ? "jpg" : meta.type}`;
      const { error: upErr } = await srv.storage.from("media").upload(path, bytes, { contentType: `image/${meta.type}`, cacheControl: "31536000", upsert: false });
      if (upErr) return { ok: false, error: "L'envoi d'une photo a échoué. Réessayez." };
      images.push(srv.storage.from("media").getPublicUrl(path).data.publicUrl);
    }
  }
  if (d.kind === "flash") {
    if (!d.regular_price || !d.flash_price) return { ok: false, error: "Indiquez le prix normal et le prix de la vente flash." };
    const { data, error } = await sb.rpc("create_flash_classified", { p_category: d.category, p_title: d.title, p_body: d.body, p_region: d.region, p_city: d.city,
      p_regular: Number(d.regular_price), p_flash: Number(d.flash_price), p_hours: Number(d.hours), p_phone: d.phone, p_images: images });
    if (error) return { ok: false, error: friendlyError(error) };
    const r = data as { id: string; status: string };
    revalidatePath("/petites-annonces"); revalidatePath("/ventes-flash");
    redirect(`/petites-annonces/${r.id}${r.status === "pending" ? "?verif=1" : "?publie=1"}`);
  }
  const rental = d.kind === "loue" || d.kind === "cherche_location";
  const kind = d.kind === "loue" ? "offre" : d.kind === "cherche_location" ? "demande" : d.kind;
  const { data, error } = await sb.rpc("create_classified_v2", { p_kind: kind, p_rent_unit: rental ? d.rent_unit : null, p_category: d.category, p_title: d.title, p_body: d.body,
    p_region: d.region, p_city: d.city, p_budget: d.budget, p_phone: d.phone, p_images: images });
  if (error) return { ok: false, error: friendlyError(error) };
  const r = data as { id: string; status: string };
  revalidatePath("/petites-annonces");
  redirect(`/petites-annonces/${r.id}${r.status === "pending" ? "?verif=1" : "?publie=1"}`);
}

/** Numéro de l'auteur : une annonce à la fois, compte connecté obligatoire (limite en base). */
export async function classifiedContactAction(id: string): Promise<{ ok: true; phone: string } | { ok: false; error: string }> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Annonce introuvable." };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("classified_contact", { p_id: id });
  if (error || !data) return { ok: false, error: friendlyError(error) };
  return { ok: true, phone: String(data) };
}

export async function setClassifiedStatusAction(id: string, action: "close" | "renew"): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Annonce introuvable." };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("set_classified_status", { p_id: id, p_action: action });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/compte/annonces"); revalidatePath("/petites-annonces"); revalidatePath(`/petites-annonces/${id}`);
  return { ok: true, message: action === "close" ? "Annonce clôturée." : "Annonce prolongée de 30 jours." };
}

export async function moderateClassifiedAction(id: string, action: "publish" | "hide"): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Annonce introuvable." };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("admin_moderate_classified", { p_id: id, p_action: action, p_note: null });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin/petites-annonces"); revalidatePath("/petites-annonces");
  return { ok: true, message: action === "publish" ? "Annonce publiée." : "Annonce retirée." };
}
