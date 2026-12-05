"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getMyShop } from "@/lib/auth";
import { supabaseServerGuest } from "@/lib/supabase/server";
import { SITE } from "@/lib/site";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { graph, metaConfigured, MetaError, openToken, toMinor } from "@/lib/meta/graph";

// Facebook Ads : chaque action revérifie le propriétaire ; la base revérifie (propriétaire + appel du serveur).
// Les publicités sont créées EN PAUSE ; l'activation (qui lance les dépenses chez Meta) exige une confirmation explicite.
const PAGE = "/vendeur/facebook-ads";
const id = z.string().regex(/^[0-9]{1,30}$/);

async function ctx() {
  if (!metaConfigured()) return { error: "La connexion Facebook Ads n'est pas encore activée sur Shoppy by MSD." } as const;
  const mine = await getMyShop();
  if (!mine?.isOwner) return { error: "Réservé au propriétaire de la boutique." } as const;
  if (!mine.canManage) return { error: "Abonnement inactif : réactivez votre boutique pour créer des publicités." } as const;
  const sb = await supabaseServerGuest();
  const { data, error } = await sb.rpc("meta_get_token", { p_shop: mine.shop.id });
  if (error || !data) return { error: "Connectez d'abord votre compte Facebook." } as const;
  let token: string;
  try { token = openToken(String(data)); } catch { return { error: "Connexion Facebook expirée : reconnectez votre compte." } as const; }
  return { mine, sb, token } as const;
}
const metaMsg = (e: unknown) => e instanceof MetaError
  ? (e.code === 190 ? "Connexion Facebook expirée : reconnectez votre compte." : `Meta a refusé : ${e.userMessage ?? e.message}`)
  : "Meta ne répond pas. Réessayez dans un instant.";

export type MetaChoices = { accounts: { id: string; name: string; currency: string; status: number }[]; pages: { id: string; name: string }[] };

/** Comptes publicitaires et Pages Facebook que le vendeur gère (lus chez Meta à la demande). */
export async function metaChoices(): Promise<{ ok: true; data: MetaChoices } | { ok: false; error: string }> {
  const c = await ctx(); if ("error" in c) return { ok: false, error: c.error! };
  try {
    const [a, p] = await Promise.all([
      graph<{ data: { id: string; name: string; currency: string; account_status: number }[] }>("/me/adaccounts", c.token, { params: { fields: "id,name,currency,account_status", limit: 50 } }),
      graph<{ data: { id: string; name: string }[] }>("/me/accounts", c.token, { params: { fields: "id,name", limit: 50 } }),
    ]);
    return { ok: true, data: { accounts: a.data.map((x) => ({ id: x.id, name: x.name, currency: x.currency, status: x.account_status })), pages: p.data } };
  } catch (e) { return { ok: false, error: metaMsg(e) }; }
}

export async function saveMetaTargetsAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const c = await ctx(); if ("error" in c) return { ok: false, error: c.error! };
  const account = String(form.get("account") ?? ""), page = String(form.get("page") ?? "");
  const choices = await metaChoices();
  if (!choices.ok) return { ok: false, error: choices.error };
  // Seuls un compte et une Page que le vendeur gère réellement sont acceptés.
  const a = choices.data.accounts.find((x) => x.id === account), p = choices.data.pages.find((x) => x.id === page);
  if (!a || !p) return { ok: false, error: "Choisissez un compte publicitaire et une Page Facebook." };
  const { error } = await c.sb.rpc("meta_set_targets", { p_shop: c.mine.shop.id, p_account: a.id, p_account_name: a.name, p_currency: a.currency, p_page: p.id, p_page_name: p.name });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(PAGE);
  return { ok: true, message: "Compte publicitaire et Page enregistrés." };
}

const adSchema = z.object({
  product: z.uuid({ message: "Choisissez un produit." }),
  message: z.string().trim().min(10, "Texte de la publicité trop court.").max(1000),
  headline: z.string().trim().min(3, "Titre trop court.").max(80),
  budget: z.coerce.number().int().positive("Budget quotidien invalide.").max(10_000_000),
  days: z.coerce.number().int().min(1).max(30),
  age_min: z.coerce.number().int().min(18).max(65).default(18),
  age_max: z.coerce.number().int().min(18).max(65).default(65),
});

export async function createMetaAdAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const p = adSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Formulaire invalide." };
  const d = p.data;
  if (d.age_min > d.age_max) return { ok: false, error: "Âge minimum supérieur à l'âge maximum." };
  const c = await ctx(); if ("error" in c) return { ok: false, error: c.error! };
  const { data: conn } = await c.sb.from("meta_connections").select("ad_account_id, currency, page_id").eq("shop_id", c.mine.shop.id).maybeSingle();
  if (!conn?.ad_account_id || !conn.page_id) return { ok: false, error: "Choisissez d'abord un compte publicitaire et une Page." };
  const { data: prod } = await c.sb.from("products").select("id, slug, title, status, images:product_images(url, position)").eq("id", d.product).eq("shop_id", c.mine.shop.id).maybeSingle();
  if (!prod || prod.status !== "published") return { ok: false, error: "Produit introuvable ou non publié." };
  const img = [...((prod.images ?? []) as { url: string; position: number }[])].sort((a, b) => a.position - b.position)[0]?.url;
  if (!img) return { ok: false, error: "Ajoutez une photo au produit avant de le promouvoir." };

  const act = conn.ad_account_id, cur = conn.currency || "XOF";
  const link = `${SITE.url}/p/${prod.slug}?src=facebook&campagne=shoppy-ads`;
  const start = new Date(Date.now() + 10 * 60_000), end = new Date(start.getTime() + d.days * 86_400_000);
  const name = `Shoppy · ${prod.title}`.slice(0, 180);
  let campaign: string | null = null, adset: string | null = null, ad: string | null = null;
  try {
    campaign = (await graph<{ id: string }>(`/${act}/campaigns`, c.token, { method: "POST", params: {
      name, objective: "OUTCOME_TRAFFIC", buying_type: "AUCTION", status: "PAUSED", special_ad_categories: [], is_adset_budget_sharing_enabled: false } })).id;
    adset = (await graph<{ id: string }>(`/${act}/adsets`, c.token, { method: "POST", params: {
      name, campaign_id: campaign, daily_budget: toMinor(d.budget, cur), billing_event: "IMPRESSIONS", optimization_goal: "LINK_CLICKS",
      bid_strategy: "LOWEST_COST_WITHOUT_CAP", start_time: start.toISOString(), end_time: end.toISOString(), status: "PAUSED",
      targeting: { geo_locations: { countries: ["SN"] }, age_min: d.age_min, age_max: d.age_max, targeting_automation: { advantage_audience: 0 } } } })).id;
    const creative = (await graph<{ id: string }>(`/${act}/adcreatives`, c.token, { method: "POST", params: {
      name, object_story_spec: { page_id: conn.page_id, link_data: { link, message: d.message, name: d.headline, picture: img,
        call_to_action: { type: "SHOP_NOW", value: { link } } } } } })).id;
    ad = (await graph<{ id: string }>(`/${act}/ads`, c.token, { method: "POST", params: { name, adset_id: adset, creative: { creative_id: creative }, status: "PAUSED" } })).id;
  } catch (e) {
    const msg = metaMsg(e);
    if (campaign) await c.sb.rpc("meta_log_ad", { p_shop: c.mine.shop.id, p_product: prod.id, p_account: act, p_campaign: campaign, p_adset: adset, p_ad: ad,
      p_title: prod.title, p_budget: d.budget, p_currency: cur, p_days: d.days, p_status: "error", p_error: msg });
    revalidatePath(PAGE);
    return { ok: false, error: msg };
  }
  const { error } = await c.sb.rpc("meta_log_ad", { p_shop: c.mine.shop.id, p_product: prod.id, p_account: act, p_campaign: campaign, p_adset: adset, p_ad: ad,
    p_title: prod.title, p_budget: d.budget, p_currency: cur, p_days: d.days, p_status: "paused", p_error: null });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(PAGE);
  return { ok: true, message: "Publicité créée chez Meta, en pause. Vérifiez-la puis activez-la quand vous êtes prêt." };
}

/** Activer (lance la diffusion et les dépenses chez Meta) ou mettre en pause. */
export async function setMetaAdStatusAction(adRow: string, active: boolean, confirmed: boolean): Promise<ActionResult> {
  if (!z.uuid().safeParse(adRow).success) return { ok: false, error: "Publicité introuvable." };
  if (active && !confirmed) return { ok: false, error: "Confirmez le budget avant d'activer." };
  const c = await ctx(); if ("error" in c) return { ok: false, error: c.error! };
  const { data: row } = await c.sb.from("meta_ads").select("id, campaign_id, adset_id, ad_id, status").eq("id", adRow).eq("shop_id", c.mine.shop.id).maybeSingle();
  if (!row || !id.safeParse(row.campaign_id).success || !row.adset_id || !row.ad_id) return { ok: false, error: "Publicité incomplète : gérez-la dans le Gestionnaire de publicités Meta." };
  const status = active ? "ACTIVE" : "PAUSED";
  try {
    // Activation de bas en haut (publicité, ensemble, campagne) ; pause par la campagne, qui arrête tout.
    if (active) for (const x of [row.ad_id, row.adset_id, row.campaign_id]) await graph(`/${x}`, c.token, { method: "POST", params: { status } });
    else await graph(`/${row.campaign_id}`, c.token, { method: "POST", params: { status } });
  } catch (e) { return { ok: false, error: metaMsg(e) }; }
  const { error } = await c.sb.rpc("meta_set_ad_status", { p_shop: c.mine.shop.id, p_id: row.id, p_status: active ? "active" : "paused" });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(PAGE);
  return { ok: true, message: active ? "Publicité activée : Meta la vérifie puis la diffuse." : "Publicité en pause." };
}

export async function disconnectMetaAction(): Promise<ActionResult> {
  const mine = await getMyShop();
  if (!mine?.isOwner) return { ok: false, error: "Réservé au propriétaire de la boutique." };
  const sb = await supabaseServerGuest();
  const { error } = await sb.rpc("meta_disconnect", { p_shop: mine.shop.id });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath(PAGE);
  return { ok: true, message: "Compte Facebook déconnecté de Shoppy. Vos publicités existantes restent dans votre compte Meta." };
}
