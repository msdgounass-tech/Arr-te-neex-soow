"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { supabaseServer, supabaseServerGuest } from "@/lib/supabase/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { isValidSenegalPhone } from "@/lib/format";
import type { OrderStatus } from "@/lib/types";

const itemSchema = z.object({ product_id: z.uuid(), variant_id: z.uuid().nullable(), quantity: z.number().int().min(1).max(99) });
const deliverySchema = z.object({
  recipient_name: z.string().trim().min(2, "Indiquez le nom de la personne qui reçoit la commande.").max(80),
  phone: z.string().trim().refine(isValidSenegalPhone, "Indiquez un numéro sénégalais valide (ex. 77 123 45 67)."),
  region: z.string().trim().min(2, "Choisissez la région."),
  city: z.string().trim().min(2, "Indiquez la ville ou le quartier.").max(80),
  address_details: z.string().trim().max(300).default(""),
  note: z.string().trim().max(500).default(""),
  payment_method: z.enum(["cash_on_delivery", "wave_direct", "orange_money_direct"]),
  zones: z.record(z.string(), z.string()).default({}),
  coupons: z.record(z.string(), z.string().trim().max(20)).default({}),
  save_address: z.boolean().default(false),
});

const attributionSchema = z.object({ source: z.string().max(20).nullable().optional(), campaign: z.string().max(80).nullable().optional() }).default({});
type Placed = { id: string; number: string; shop: string; code?: string };

/**
 * Passe les commandes (une par boutique). Deux cas :
 * - compte réel : comportement habituel ;
 * - invité (session anonyme Supabase) : limite persistante par connexion, champ piège anti-robot, clé serveur exigée
 *   par la base, puis remise d'un code secret de suivi par commande (affiché une seule fois).
 */
export async function placeOrdersAction(items: unknown, delivery: unknown, attribution?: unknown): Promise<ActionResult<Placed[]>> {
  const it = z.array(itemSchema).min(1).max(50).safeParse(items);
  if (!it.success) return { ok: false, error: "Votre panier contient un article invalide. Actualisez la page." };
  const raw = (delivery ?? {}) as Record<string, unknown>;
  const d = deliverySchema.safeParse(raw);
  if (!d.success) {
    const fields: Record<string, string> = {};
    for (const issue of d.error.issues) fields[String(issue.path[0])] ??= issue.message;
    return { ok: false, error: "Vérifiez les informations de livraison.", fields };
  }
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return { ok: false, error: "Choisissez « Commander sans compte » ou connectez-vous pour commander." };
  const guest = Boolean(auth.user.is_anonymous);
  if (guest) {
    if (typeof raw.website === "string" && raw.website.trim()) return { ok: false, error: "Commande refusée." }; // champ piège rempli par un robot
    if (!(await rateLimit("guest_order", clientIp(await headers())))) return { ok: false, error: "Trop de commandes envoyées depuis cette connexion. Réessayez dans une heure ou créez un compte." };
    if (!process.env.GUEST_ORDER_KEY) return { ok: false, error: "La commande sans compte est momentanément indisponible. Créez un compte pour commander." };
  }
  const { save_address, ...payload } = d.data;
  const client = guest ? await supabaseServerGuest() : sb;
  const { data, error } = await client.rpc("place_orders", { p_items: it.data, p_delivery: payload });
  if (error) return { ok: false, error: friendlyError(error) };
  const placed = (data ?? []) as Placed[];
  // Origine de la visite (lien WhatsApp, Facebook, Instagram, TikTok…) et campagne : pour mesurer ce qui génère des commandes.
  const att = attributionSchema.safeParse(attribution ?? {});
  if (placed.length) await sb.rpc("set_order_attribution", { p_orders: placed.map((o) => o.id), p_source: att.success ? att.data.source ?? null : null,
    p_campaign: att.success ? att.data.campaign ?? null : null }).then(() => undefined, () => undefined);
  if (guest) {
    for (const o of placed) {
      const { data: code } = await sb.rpc("create_order_access_code", { p_order: o.id });
      if (typeof code === "string") o.code = code;
    }
  } else if (save_address) {
    const { count } = await sb.from("addresses").select("id", { count: "exact", head: true });
    await sb.from("addresses").insert({ user_id: auth.user.id, recipient_name: payload.recipient_name, phone: payload.phone, region: payload.region,
      city: payload.city, details: payload.address_details, is_default: !count });
  }
  revalidatePath("/compte/commandes");
  return { ok: true, data: placed };
}

export type GuestOrder = {
  number: string; status: OrderStatus; created_at: string; status_note: string | null; tracking_note: string | null;
  subtotal: number; discount: number; delivery_fee: number | null; total: number; delivery_label: string | null; payment_method: string;
  recipient_name: string; city: string; region: string; phone_hint: string;
  shop: { id: string; name: string; slug: string; phone: string | null; whatsapp: string | null };
  items: { title: string; variant: string | null; quantity: number; unit_price: number; line_total: number; image: string | null }[];
  events: { status: OrderStatus; at: string }[];
};

/** Suivi d'une commande avec son numéro et son code secret (sans compte). */
export async function lookupOrderAction(number: string, code: string): Promise<ActionResult<GuestOrder>> {
  if (!/^[A-Za-z]{2}-\d{6}-\d{1,6}$/.test(number.trim()) || code.replace(/[^A-Za-z0-9]/g, "").length !== 12) return { ok: false, error: "Vérifiez le numéro de commande (ex. MS-261128-12) et le code à 12 caractères." };
  if (!(await rateLimit("order_lookup", clientIp(await headers())))) return { ok: false, error: "Trop d'essais. Réessayez dans une heure." };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("guest_order_lookup", { p_number: number.trim().toUpperCase(), p_code: code });
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data) return { ok: false, error: "Numéro de commande ou code de suivi incorrect." };
  return { ok: true, data: data as GuestOrder };
}

/** Rattache au compte connecté les commandes passées en invité sur cet appareil (numéro + code mémorisés localement). */
export async function claimGuestOrdersAction(list: { number: string; code: string }[]): Promise<ActionResult<{ claimed: string[]; done: string[] }>> {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user || auth.user.is_anonymous) return { ok: false, error: "Connectez-vous à votre compte." };
  const claimed: string[] = []; const done: string[] = [];
  for (const g of list.slice(0, 20)) {
    const { data, error } = await sb.rpc("claim_guest_order", { p_number: String(g.number), p_code: String(g.code) });
    if (!error && data) { claimed.push(String(data)); done.push(g.number); }
    else if (!error && !data) done.push(g.number); // code incorrect : inutile de réessayer
    else if (error && /COMMANDE_DEJA_RATTACHEE|CODE_INVALIDE/.test(error.message)) done.push(g.number);
  }
  if (claimed.length) revalidatePath("/compte/commandes");
  return { ok: true, data: { claimed, done } };
}

export async function setOrderStatusAction(orderId: string, status: OrderStatus, note?: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(orderId).success) return { ok: false, error: "Commande introuvable." };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("set_order_status", { p_order: orderId, p_status: status, p_note: note?.trim() || null });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/vendeur/commandes/${orderId}`); revalidatePath("/vendeur/commandes"); revalidatePath(`/compte/commandes/${orderId}`); revalidatePath("/vendeur");
  return { ok: true };
}

export async function submitReviewAction(orderId: string, rating: number, comment: string): Promise<ActionResult> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("submit_review", { p_order: orderId, p_rating: rating, p_comment: comment.slice(0, 1000) });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(`/compte/commandes/${orderId}`);
  return { ok: true };
}
