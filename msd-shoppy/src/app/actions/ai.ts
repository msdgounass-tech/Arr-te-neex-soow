"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";

/** Coût d'achat privé d'un produit (RLS : seul le propriétaire de la boutique y accède). */
export async function saveCostAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const p = z.object({ productId: z.string().uuid(), unit: z.coerce.number().int().min(0).max(100_000_000), extra: z.coerce.number().int().min(0).max(100_000_000) })
    .safeParse({ productId: form.get("productId"), unit: form.get("unit") || 0, extra: form.get("extra") || 0 });
  if (!p.success) return { ok: false, error: "Montant invalide." };
  const sb = await supabaseServer();
  const { data: prod } = await sb.from("products").select("shop_id").eq("id", p.data.productId).maybeSingle();
  if (!prod) return { ok: false, error: "Produit introuvable." };
  const { error } = await sb.from("product_costs").upsert({ product_id: p.data.productId, shop_id: prod.shop_id, unit_cost: p.data.unit, extra_cost: p.data.extra, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/ia/prix");
  return { ok: true, message: "Coût enregistré (visible par vous seul)." };
}

export async function generatePlanAction(): Promise<ActionResult> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("generate_action_plan");
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/ia", "layout");
  return { ok: true, message: data ? `${data} recommandation(s) analysée(s) pour cette semaine.` : "Aucune nouvelle recommandation : tout est à jour." };
}

export async function setActionStatusAction(id: string, status: "accepted" | "refused" | "postponed" | "done" | "proposed"): Promise<ActionResult> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("set_ai_action_status", { p_id: id, p_status: status });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/ia", "layout");
  return { ok: true, message: { accepted: "Recommandation acceptée.", refused: "Recommandation écartée.", postponed: "Reportée d'une semaine.", done: "Bravo, c'est fait !", proposed: "Remise à faire." }[status] };
}

/** Crée un brouillon à partir d'une proposition de Shoppy AI. Jamais publié automatiquement : le vendeur ajoute ses photos et publie. */
export async function createDraftFromAiAction(input: { title: string; description: string; category: string | null; price: number; stock: number | null }): Promise<ActionResult & { id?: string }> {
  const p = z.object({ title: z.string().trim().min(3, "Titre trop court.").max(120), description: z.string().max(5000), category: z.string().nullable(),
    price: z.number().int().positive("Indiquez le prix de vente."), stock: z.number().int().min(0).nullable() }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  const { data: sid } = user ? await sb.rpc("my_shop_id") : { data: null };
  const shop = sid ? { id: sid as string } : null;
  if (!shop) return { ok: false, error: friendlyError({ message: "AUCUNE_BOUTIQUE" }) };
  const { data: cat } = p.data.category ? await sb.from("categories").select("id").eq("slug", p.data.category).maybeSingle() : { data: null };
  const { data, error } = await sb.from("products").insert({ shop_id: shop.id, title: p.data.title, description: p.data.description,
    price: p.data.price, stock: p.data.stock, category_id: cat?.id ?? null, status: "draft" }).select("id").single();
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/produits");
  return { ok: true, message: "Brouillon créé. Ajoutez vos photos puis publiez.", id: data.id };
}

export async function aiFeedbackAction(id: number, value: 1 | -1): Promise<void> {
  const sb = await supabaseServer();
  await sb.rpc("ai_feedback", { p_id: id, p_value: value });
}
