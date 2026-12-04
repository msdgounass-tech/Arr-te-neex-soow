"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";

/**
 * Outils de croissance des formules : ventes flash, mise en avant, relances, campagnes, employés.
 * Toutes les règles (formule, quotas, délais, anti-fausse remise) sont appliquées par la base ;
 * ces actions ne font que valider la forme des données et relayer l'erreur en français.
 */
const uuid = z.string().uuid("Produit invalide.");

async function call(fn: string, args: Record<string, unknown>, paths: string[], ok: string): Promise<ActionResult<unknown>> {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, error: "Connectez-vous pour continuer." };
  const { data, error } = await sb.rpc(fn, args);
  if (error) return { ok: false, error: friendlyError(error) };
  for (const p of paths) revalidatePath(p);
  return { ok: true, data, message: ok };
}

export async function setFlashAction(product: string, percent: number, hours: number) {
  const p = z.object({ product: uuid, percent: z.number().int().min(5).max(70), hours: z.number().int().min(1).max(168) })
    .safeParse({ product, percent, hours });
  if (!p.success) return { ok: false, error: p.error.issues[0].message } as ActionResult<unknown>;
  return call("set_flash_sale", { p_product: product, p_percent: percent, p_hours: hours }, ["/vendeur/ventes-flash", "/ventes-flash", "/"], "Vente flash lancée.");
}
export async function stopFlashAction(product: string) {
  if (!uuid.safeParse(product).success) return { ok: false, error: "Produit invalide." } as ActionResult<unknown>;
  return call("stop_flash_sale", { p_product: product }, ["/vendeur/ventes-flash", "/ventes-flash", "/"], "Vente flash arrêtée.");
}
export async function featureAction(product: string, days: number) {
  if (!uuid.safeParse(product).success || !Number.isInteger(days) || days < 1 || days > 7) return { ok: false, error: "Durée non autorisée pour cet outil." } as ActionResult<unknown>;
  return call("feature_product", { p_product: product, p_days: days }, ["/vendeur/croissance", "/"], "Produit mis en avant.");
}
export async function unfeatureAction(product: string) {
  if (!uuid.safeParse(product).success) return { ok: false, error: "Produit invalide." } as ActionResult<unknown>;
  return call("unfeature_product", { p_product: product }, ["/vendeur/croissance", "/"], "Mise en avant retirée.");
}
export async function notifyInterestedAction(product: string, message: string) {
  if (!uuid.safeParse(product).success) return { ok: false, error: "Produit invalide." } as ActionResult<unknown>;
  const r = await call("notify_interested", { p_product: product, p_message: String(message ?? "").slice(0, 200) }, ["/vendeur/croissance"], "");
  if (r.ok) r.message = `Relance envoyée à ${r.data} client${Number(r.data) > 1 ? "s" : ""} intéressé${Number(r.data) > 1 ? "s" : ""}.`;
  return r;
}
export async function startCampaignAction(product: string, days: number, category: number | null) {
  if (!uuid.safeParse(product).success || !Number.isInteger(days) || days < 1 || days > 14) return { ok: false, error: "Durée non autorisée pour cet outil." } as ActionResult<unknown>;
  return call("start_campaign", { p_product: product, p_days: days, p_category: category || null }, ["/vendeur/campagnes", "/"], "Campagne lancée.");
}
export async function stopCampaignAction(id: string) {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Campagne invalide." } as ActionResult<unknown>;
  return call("stop_campaign", { p_campaign: id }, ["/vendeur/campagnes", "/"], "Campagne arrêtée.");
}
export async function inviteStaffAction(email: string) {
  const e = z.string().trim().email("Adresse e-mail invalide.").safeParse(email);
  if (!e.success) return { ok: false, error: e.error.issues[0].message } as ActionResult<unknown>;
  return call("invite_staff", { p_email: e.data }, ["/vendeur/equipe"], "Invitation envoyée. La personne la retrouvera dans son compte.");
}
export async function removeStaffAction(shop: string, user: string) {
  return call("remove_staff", { p_shop: shop, p_user: user }, ["/vendeur/equipe", "/compte/equipe", "/compte"], "Accès retiré.");
}
export async function acceptInviteAction(shop: string) {
  return call("accept_staff_invite", { p_shop: shop }, ["/compte/equipe", "/compte", "/vendeur"], "Invitation acceptée : vous pouvez gérer la boutique.");
}
