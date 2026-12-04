"use server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { supabaseServer, supabaseServerGuest } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { imageSize } from "@/lib/image-meta";
import { isValidSenegalPhone } from "@/lib/format";

const MAX_BYTES = 5 * 1024 * 1024;

async function ctx() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  const user = data.user;
  const { data: sid } = user ? await sb.rpc("my_shop_id") : { data: null }; // propriétaire ou employé
  const { data: shop } = sid ? await sb.from("shops").select("id, slug, owner_id").eq("id", sid as string).maybeSingle() : { data: null };
  return { sb, user, shop: shop as { id: string; slug: string; owner_id: string } | null };
}

const phone = z.string().trim().refine((v) => v === "" || isValidSenegalPhone(v), "Numéro sénégalais invalide (ex. 77 123 45 67).");
const shopSchema = z.object({
  name: z.string().trim().min(2, "Le nom doit contenir au moins 2 caractères.").max(60, "60 caractères maximum."),
  description: z.string().trim().max(2000),
  domain_id: z.coerce.number().int().positive("Choisissez un domaine d'activité."),
  specialties: z.array(z.coerce.number().int()).max(10, "10 spécialités maximum."),
  region: z.string().trim().min(2, "Choisissez la région."),
  city: z.string().trim().min(2, "Indiquez la ville.").max(80),
  public_phone: phone, public_whatsapp: phone,
  public_email: z.string().trim().refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Adresse e-mail invalide."),
}).refine((d) => d.public_phone || d.public_whatsapp, { message: "Indiquez au moins un numéro public : téléphone ou WhatsApp.", path: ["public_phone"] });

function readShopForm(form: FormData) {
  return { name: form.get("name"), description: form.get("description") ?? "", domain_id: form.get("domain_id"),
    specialties: form.getAll("specialties"), region: form.get("region"), city: form.get("city"),
    public_phone: form.get("public_phone") ?? "", public_whatsapp: form.get("public_whatsapp") ?? "", public_email: form.get("public_email") ?? "" };
}
function fieldErrors(err: z.ZodError) {
  const fields: Record<string, string> = {};
  for (const i of err.issues) fields[String(i.path[0])] ??= i.message;
  return fields;
}

/** Envoie une image dans le stockage après vérification du propriétaire. Retourne l'URL publique. */
/** Envoi avec la session du vendeur + clé serveur : le stockage n'accepte que le dossier de sa propre boutique (media_owner_insert) et que les envois du site (migration 29). */
async function storeImage(sb: Awaited<ReturnType<typeof supabaseServer>>, shopId: string, file: File, folder: string): Promise<{ url: string; width: number; height: number } | { error: string }> {
  if (file.size > MAX_BYTES) return { error: "Image trop lourde (5 Mo maximum)." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const meta = imageSize(bytes);
  if (!meta) return { error: "Format non pris en charge. Utilisez une photo JPEG, PNG ou WebP." };
  if (meta.width < 200 || meta.height < 200) return { error: "Image trop petite (200 × 200 pixels minimum)." };
  const path = `shops/${shopId}/${folder}/${randomUUID()}.${meta.type === "jpeg" ? "jpg" : meta.type}`;
  // Envoi avec la clé serveur : la base refuse tout dépôt direct dans « media » qui ne passe pas par cette vérification (migration 29).
  const srv = await supabaseServerGuest();
  const { error } = await srv.storage.from("media").upload(path, bytes, { contentType: `image/${meta.type}`, cacheControl: "31536000", upsert: false });
  if (error) return { error: "L'envoi de l'image a échoué. Réessayez." };
  return { url: sb.storage.from("media").getPublicUrl(path).data.publicUrl, width: meta.width, height: meta.height };
}

export async function createShopAction(_: ActionResult<{ slug: string }> | null, form: FormData): Promise<ActionResult<{ slug: string }>> {
  const parsed = shopSchema.safeParse(readShopForm(form));
  if (!parsed.success) return { ok: false, error: "Vérifiez les informations de la boutique.", fields: fieldErrors(parsed.error) };
  if (!form.get("seller_terms")) return { ok: false, error: "Acceptez les conditions vendeurs pour créer votre boutique." };
  const { sb, user } = await ctx();
  if (!user) return { ok: false, error: "Connectez-vous pour créer votre boutique." };
  const d = parsed.data;
  const { data: id, error } = await sb.rpc("create_shop", {
    p_name: d.name, p_description: d.description, p_domain_id: d.domain_id, p_specialties: d.specialties, p_country: "SN",
    p_region: d.region, p_city: d.city, p_public_phone: d.public_phone, p_public_whatsapp: d.public_whatsapp, p_public_email: d.public_email, p_logo_url: null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  const logo = form.get("logo");
  let warning: string | undefined;
  if (logo instanceof File && logo.size > 0) {
    const up = await storeImage(sb, id as string, logo, "logo");
    if ("error" in up) warning = `Boutique créée, mais le logo n'a pas pu être enregistré : ${up.error}`;
    else await sb.from("shops").update({ logo_url: up.url }).eq("id", id);
  }
  const { data: shop } = await sb.from("shops").select("slug").eq("id", id).single();
  revalidatePath("/vendeur"); revalidatePath("/");
  return { ok: true, data: { slug: shop?.slug ?? "" }, message: warning };
}

export async function updateShopAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = shopSchema.safeParse(readShopForm(form));
  if (!parsed.success) return { ok: false, error: "Vérifiez les informations de la boutique.", fields: fieldErrors(parsed.error) };
  const { sb, shop, user } = await ctx();
  if (!shop) return { ok: false, error: "Boutique introuvable." };
  if (shop.owner_id !== user?.id) return { ok: false, error: friendlyError("PROPRIETAIRE_UNIQUEMENT") };
  const { data: canManage } = await sb.rpc("shop_can_manage", { p_shop: shop.id });
  if (!canManage) return { ok: false, error: friendlyError("ABONNEMENT_INACTIF") };
  const { specialties, ...d } = parsed.data;
  const patch: Record<string, unknown> = { ...d, public_phone: d.public_phone || null, public_whatsapp: d.public_whatsapp || null, public_email: d.public_email || null,
    return_policy: String(form.get("return_policy") ?? "").trim().slice(0, 1000) || null, address_public: String(form.get("address_public") ?? "").trim().slice(0, 200) || null,
    is_published: form.get("is_published") === "on" };
  for (const [key, folder] of [["logo", "logo"], ["cover", "cover"]] as const) {
    const f = form.get(key);
    if (f instanceof File && f.size > 0) {
      const up = await storeImage(sb, shop.id, f, folder);
      if ("error" in up) return { ok: false, error: up.error };
      patch[`${key}_url`] = up.url;
    }
  }
  const { error } = await sb.from("shops").update(patch).eq("id", shop.id);
  if (error) return { ok: false, error: friendlyError(error) };
  await sb.from("shop_specialties").delete().eq("shop_id", shop.id);
  if (specialties.length) {
    const { error: e2 } = await sb.from("shop_specialties").insert(specialties.map((c) => ({ shop_id: shop.id, category_id: c })));
    if (e2) return { ok: false, error: friendlyError(e2) };
  }
  revalidatePath("/vendeur", "layout"); revalidatePath(`/b/${shop.slug}`);
  return { ok: true, message: "Boutique mise à jour." };
}

// ───────────── Produits ─────────────
const productSchema = z.object({
  title: z.string().trim().min(3, "Le titre doit contenir au moins 3 caractères.").max(120, "120 caractères maximum."),
  description: z.string().trim().max(5000),
  price: z.coerce.number({ message: "Indiquez un prix." }).int("Prix en francs CFA, sans décimales.").min(1, "Indiquez un prix.").max(100_000_000),
  compare_at_price: z.union([z.literal(""), z.coerce.number().int().positive()]).transform((v) => (v === "" ? null : v)),
  category_id: z.union([z.literal(""), z.coerce.number().int().positive()]).transform((v) => (v === "" ? null : v)),
  sku: z.string().trim().max(60).transform((v) => v || null),
  availability: z.enum(["in_stock", "out_of_stock", "on_order"]),
  stock: z.union([z.literal(""), z.coerce.number().int().min(0)]).transform((v) => (v === "" ? null : v)),
  sale_enabled: z.string().optional().transform((v) => v === "on"),
  rent_enabled: z.string().optional().transform((v) => v === "on"),
  rent_price: z.union([z.literal(""), z.coerce.number().int().positive().max(100_000_000)]).optional().transform((v) => (v === "" || v == null ? null : v)),
  rent_unit: z.enum(["jour", "semaine", "mois"]).optional().default("jour"),
  rent_deposit: z.union([z.literal(""), z.coerce.number().int().min(0).max(100_000_000)]).optional().transform((v) => (v === "" || v == null ? null : v)),
}).superRefine((v, ctx) => {
  if (!v.sale_enabled && !v.rent_enabled) ctx.addIssue({ code: "custom", path: ["rent_enabled"], message: "Cochez au moins « À vendre » ou « À louer »." });
  if (v.rent_enabled && !v.rent_price) ctx.addIssue({ code: "custom", path: ["rent_price"], message: "Indiquez le prix de location." });
}).transform((v) => ({ ...v, rent_unit: v.rent_enabled ? v.rent_unit : null, rent_price: v.rent_enabled ? v.rent_price : null, rent_deposit: v.rent_enabled ? v.rent_deposit : null }));
const variantSchema = z.object({
  id: z.string().optional(), size: z.string().trim().max(40).optional(), color: z.string().trim().max(40).optional(), model: z.string().trim().max(60).optional(),
  sku: z.string().trim().max(60).optional(), price: z.number().int().positive().nullable().optional(), stock: z.number().int().min(0).nullable().optional(),
});

export async function saveProductAction(input: { id?: string; fields: Record<string, string>; variants: unknown; imageOrder: string[]; publish: boolean }):
  Promise<ActionResult<{ id: string; status: string }>> {
  const p = productSchema.safeParse(input.fields);
  if (!p.success) return { ok: false, error: "Vérifiez les informations du produit.", fields: fieldErrors(p.error) };
  const v = z.array(variantSchema).max(50).safeParse(input.variants ?? []);
  if (!v.success) return { ok: false, error: "Une variante est invalide." };
  if (p.data.compare_at_price != null && p.data.compare_at_price <= p.data.price) return { ok: false, error: "L'ancien prix doit être supérieur au prix actuel.", fields: { compare_at_price: "Doit être supérieur au prix." } };
  const { sb, shop } = await ctx();
  if (!shop) return { ok: false, error: "Créez d'abord votre boutique." };

  let id = input.id;
  if (id) {
    let { error } = await sb.from("products").update(p.data).eq("id", id).eq("shop_id", shop.id);
    if (error?.message.includes("ANNONCE_A_VERIFIER")) {
      // Texte à risque sur une annonce publiée : enregistré en brouillon et envoyé en vérification.
      ({ error } = await sb.from("products").update({ ...p.data, status: "draft" }).eq("id", id).eq("shop_id", shop.id));
      if (!error) { await sb.rpc("request_listing_review", { p_product: id }); revalidatePath("/vendeur/produits");
        return { ok: false, error: friendlyError({ message: "ANNONCE_A_VERIFIER" }), data: { id: id!, status: "draft" } } as ActionResult<{ id: string; status: string }>; }
    }
    if (error) return { ok: false, error: friendlyError(error) };
  } else {
    const { data, error } = await sb.from("products").insert({ ...p.data, shop_id: shop.id, status: "draft" }).select("id").single();
    if (error) return { ok: false, error: friendlyError(error) };
    id = data.id as string;
  }
  // Variantes : on remplace l'ensemble (les commandes conservent un instantané, rien n'est perdu)
  const variants = v.data.filter((x) => x.size || x.color || x.model);
  const keep = variants.filter((x) => x.id).map((x) => x.id!);
  const del = sb.from("product_variants").delete().eq("product_id", id);
  const { error: dErr } = keep.length ? await del.not("id", "in", `(${keep.join(",")})`) : await del;
  if (dErr) return { ok: false, error: friendlyError(dErr) };
  for (const [i, x] of variants.entries()) {
    const row = { product_id: id, size: x.size || null, color: x.color || null, model: x.model || null, sku: x.sku || null, price: x.price ?? null, stock: x.stock ?? null, position: i, active: true };
    const { error } = x.id ? await sb.from("product_variants").update(row).eq("id", x.id) : await sb.from("product_variants").insert(row);
    if (error) return { ok: false, error: friendlyError(error) };
  }
  for (const [i, imgId] of input.imageOrder.entries()) await sb.from("product_images").update({ position: i }).eq("id", imgId).eq("product_id", id);

  let status = "draft";
  if (input.publish) {
    const { error } = await sb.rpc("publish_product", { p_product: id });
    if (error) {
      if (error.message.includes("ANNONCE_A_VERIFIER")) await sb.rpc("request_listing_review", { p_product: id });
      revalidatePath("/vendeur/produits"); return { ok: false, error: friendlyError(error), data: { id, status: "draft" } } as ActionResult<{ id: string; status: string }>;
    }
    status = "published";
  } else {
    const { data } = await sb.from("products").select("status").eq("id", id).single();
    status = data?.status ?? "draft";
  }
  revalidatePath("/vendeur/produits"); revalidatePath(`/b/${shop.slug}`); revalidatePath("/");
  return { ok: true, data: { id, status } };
}

export async function uploadProductImageAction(productId: string, form: FormData): Promise<ActionResult<{ id: string; url: string; width: number }>> {
  const { sb, shop } = await ctx();
  if (!shop) return { ok: false, error: "Créez d'abord votre boutique." };
  const { data: product } = await sb.from("products").select("id").eq("id", productId).eq("shop_id", shop.id).maybeSingle();
  if (!product) return { ok: false, error: "Produit introuvable." };
  const { count } = await sb.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", productId);
  if ((count ?? 0) >= 8) return { ok: false, error: "8 photos maximum par produit." };
  const file = form.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Aucune image reçue." };
  const up = await storeImage(sb, shop.id, file, "products");
  if ("error" in up) return { ok: false, error: up.error };
  const { data, error } = await sb.from("product_images").insert({ product_id: productId, url: up.url, width: up.width, height: up.height, position: count ?? 0 }).select("id").single();
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/vendeur/produits/${productId}`);
  return { ok: true, data: { id: data.id as string, url: up.url, width: up.width } };
}

export async function deleteProductImageAction(imageId: string): Promise<ActionResult> {
  const { sb } = await ctx();
  const { error } = await sb.from("product_images").delete().eq("id", imageId);
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true };
}

export async function setProductStatusAction(productId: string, status: "published" | "hidden" | "draft"): Promise<ActionResult> {
  const { sb, shop } = await ctx();
  if (!shop) return { ok: false, error: "Boutique introuvable." };
  const { error } = status === "published" ? await sb.rpc("publish_product", { p_product: productId })
    : await sb.from("products").update({ status }).eq("id", productId).eq("shop_id", shop.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/produits"); revalidatePath(`/b/${shop.slug}`);
  return { ok: true, message: status === "published" ? "Produit publié." : status === "hidden" ? "Produit masqué." : "Produit repassé en brouillon." };
}

export async function deleteProductAction(productId: string): Promise<ActionResult> {
  const { sb, shop } = await ctx();
  if (!shop) return { ok: false, error: "Boutique introuvable." };
  const { error } = await sb.from("products").delete().eq("id", productId).eq("shop_id", shop.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/produits"); revalidatePath(`/b/${shop.slug}`);
  return { ok: true, message: "Produit supprimé. Les commandes passées restent consultables." };
}

// ───────────── Livraison ─────────────
const zoneSchema = z.object({
  name: z.string().trim().min(2, "Donnez un nom à cette option.").max(60), method: z.enum(["delivery", "pickup", "shipping"]),
  regions: z.array(z.string()).max(14), fee: z.union([z.literal(""), z.coerce.number().int().min(0)]).transform((v) => (v === "" ? null : v)),
  min_days: z.coerce.number().int().min(0).max(60), max_days: z.coerce.number().int().min(0).max(90),
}).refine((z) => z.max_days >= z.min_days, { message: "Le délai maximum doit être supérieur ou égal au minimum.", path: ["max_days"] });

export async function saveZoneAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = zoneSchema.safeParse({ name: form.get("name"), method: form.get("method"), regions: form.getAll("regions"), fee: form.get("fee") ?? "",
    min_days: form.get("min_days"), max_days: form.get("max_days") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { sb, shop } = await ctx();
  if (!shop) return { ok: false, error: "Boutique introuvable." };
  const id = String(form.get("id") ?? "");
  const { error } = id ? await sb.from("shop_delivery_zones").update(parsed.data).eq("id", id).eq("shop_id", shop.id)
    : await sb.from("shop_delivery_zones").insert({ ...parsed.data, shop_id: shop.id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/livraison"); revalidatePath(`/b/${shop.slug}`);
  return { ok: true, message: "Option de livraison enregistrée." };
}

export async function deleteZoneAction(id: string): Promise<ActionResult> {
  const { sb, shop } = await ctx();
  if (!shop) return { ok: false, error: "Boutique introuvable." };
  const { error } = await sb.from("shop_delivery_zones").update({ active: false }).eq("id", id).eq("shop_id", shop.id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/livraison");
  return { ok: true };
}

// ───────────── Assistant & abonnement ─────────────
export async function setAssistantStepAction(stepKey: string, status: "done" | "dismissed" | "reset"): Promise<ActionResult> {
  const { sb, user } = await ctx();
  if (!user) return { ok: false, error: "Connectez-vous." };
  const { error } = status === "reset" ? await sb.from("assistant_progress").delete().eq("user_id", user.id).eq("step_key", stepKey)
    : await sb.from("assistant_progress").upsert({ user_id: user.id, step_key: stepKey, status, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur", "layout");
  return { ok: true };
}

export async function declarePaymentAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = z.object({ method: z.enum(["wave", "orange_money", "autre"]), reference: z.string().trim().min(3, "Indiquez la référence de la transaction.").max(80),
    plan: z.enum(["starter", "pro", "business"], "Choisissez une formule."), cycle: z.enum(["monthly", "yearly"]) })
    .safeParse({ method: form.get("method"), reference: form.get("reference"), plan: form.get("plan"), cycle: form.get("cycle") ?? "monthly" });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { sb } = await ctx();
  // Le montant est calculé par la base à partir de la formule et de la période : rien n'est fourni par le navigateur.
  const { error } = await sb.rpc("declare_subscription_payment", { p_method: parsed.data.method, p_reference: parsed.data.reference, p_plan: parsed.data.plan, p_cycle: parsed.data.cycle });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur", "layout");
  return { ok: true, message: "Paiement déclaré. Il sera vérifié avant l'activation de votre abonnement." };
}

const couponSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,20}$/, "Code : 3 à 20 lettres, chiffres ou tirets (ex. TABASKI10)."),
  kind: z.enum(["percent", "amount"]), value: z.coerce.number().int().positive("Indiquez la remise."),
  min_subtotal: z.coerce.number().int().min(0).default(0), ends_at: z.string().optional(), max_uses: z.coerce.number().int().positive().optional(),
});

/** Création d'un coupon (RLS : propriétaire, abonnement actif, formule Pro ou Business). */
export async function createCouponAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const p = couponSchema.safeParse({ code: form.get("code"), kind: form.get("kind"), value: form.get("value"), min_subtotal: form.get("min_subtotal") || 0,
    ends_at: form.get("ends_at") || undefined, max_uses: form.get("max_uses") || undefined });
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  if (p.data.kind === "percent" && p.data.value > 90) return { ok: false, error: "La remise ne peut pas dépasser 90 %." };
  const { sb, shop } = await ctx();
  if (!shop) return { ok: false, error: "Créez d'abord votre boutique." };
  const { error } = await sb.from("coupons").insert({ shop_id: shop.id, ...p.data, ends_at: p.data.ends_at ? new Date(p.data.ends_at + "T23:59:59").toISOString() : null });
  if (error) return { ok: false, error: error.code === "23505" ? "Ce code existe déjà." : error.message.includes("row-level") ? "Les coupons sont inclus dans les formules Pro et Business." : friendlyError(error) };
  revalidatePath("/vendeur/coupons");
  return { ok: true, message: "Coupon créé. Partagez le code à vos clients." };
}

export async function toggleCouponAction(id: string, active: boolean): Promise<ActionResult> {
  const { sb } = await ctx();
  const { error } = await sb.from("coupons").update({ active }).eq("id", id);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/coupons");
  return { ok: true, message: active ? "Coupon réactivé." : "Coupon désactivé." };
}

export async function setReferrerAction(code: string): Promise<ActionResult> {
  const { sb } = await ctx();
  const { error } = await sb.rpc("set_shop_referrer", { p_code: code });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/parrainage");
  return { ok: true, message: "Parrain enregistré. Merci !" };
}
export async function setReferrerFormAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return setReferrerAction(String(form.get("code") ?? ""));
}

export async function setTrackingAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = String(form.get("orderId") ?? ""); const note = String(form.get("note") ?? "").slice(0, 200);
  const { sb } = await ctx();
  const { error } = await sb.rpc("set_order_tracking", { p_order: id, p_note: note });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/vendeur/commandes/${id}`);
  return { ok: true, message: note.trim() ? "Suivi envoyé au client." : "Suivi effacé." };
}

/** Pièce d'identité : envoyée au serveur, qui vérifie la taille et le VRAI type du fichier (signature des premiers octets)
 *  avant de la ranger dans l'espace privé « kyc » ; le dépôt direct depuis le navigateur est refusé par la base (migration 30). */
export async function submitVerificationAction(form: FormData): Promise<ActionResult> {
  const p = z.object({ name: z.string().trim().min(3, "Indiquez le nom complet (ou la raison sociale).").max(120), type: z.enum(["cni", "passeport", "ninea"]),
    last4: z.string().trim().regex(/^[A-Za-z0-9]{2,6}$/, "Indiquez les 4 derniers caractères du numéro.") })
    .safeParse({ name: form.get("name"), type: form.get("type"), last4: form.get("last4") });
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Ajoutez une photo nette du document." };
  if (file.size > 5 * 1024 * 1024) return { ok: false, error: "Fichier trop lourd (5 Mo maximum)." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? { ext: "jpg", type: "image/jpeg" }
    : bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 ? { ext: "png", type: "image/png" }
    : bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d ? { ext: "pdf", type: "application/pdf" } : null;
  if (!kind) return { ok: false, error: "Format non pris en charge : photo JPEG ou PNG, ou document PDF." };
  const { sb, shop } = await ctx();
  if (!shop) return { ok: false, error: "Ouvrez d'abord votre boutique." };
  const path = `${shop.id}/${randomUUID()}.${kind.ext}`;
  const srv = await supabaseServerGuest();
  const up = await srv.storage.from("kyc").upload(path, bytes, { contentType: kind.type, upsert: false });
  if (up.error) return { ok: false, error: "L'envoi du document a échoué. Réessayez." };
  const { error } = await sb.rpc("submit_verification", { p_name: p.data.name, p_type: p.data.type, p_last4: p.data.last4, p_path: `kyc/${path}` });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/confiance");
  return { ok: true, message: "Document envoyé. L'équipe Shoppy vous répond par notification." };
}
