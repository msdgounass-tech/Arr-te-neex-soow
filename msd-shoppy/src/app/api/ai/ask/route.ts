import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { AiError, aiConfigured, getProvider } from "@/lib/ai/provider";
import { rateLimit } from "@/lib/rate-limit";
import { formatPrice } from "@/lib/format";

export const runtime = "nodejs";
export const maxDuration = 30;

const body = z.object({ productId: z.string().uuid(), question: z.string().trim().min(3).max(300) });
const schema = z.object({
  found: z.boolean().describe("true seulement si la réponse figure dans les informations fournies"),
  answer: z.string().describe("Réponse courte (1 à 3 phrases) au client, ou explication que l'information n'est pas sur la fiche"),
});
const SYSTEM = `Tu es l'assistant acheteur de Shoppy by MSD (marketplace au Sénégal). Tu réponds à un client à propos d'UN produit,
uniquement avec les informations de la fiche fournies (titre, description, prix, disponibilité, stock, ville, livraison).
Si l'information n'y figure pas, réponds found=false et dis simplement que le vendeur pourra répondre. N'invente jamais rien
(pas de délai, de garantie, de matière, de taille ou de remise non indiqués). Réponds en français simple et poli.`;

/** Assistant acheteur : réponse tirée de la fiche, plafonnée par visiteur et par jour. */
export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnu";
  if (!rateLimit(`ask:${ip}`, 6, 10 * 60_000)) return NextResponse.json({ error: "Trop de questions en peu de temps. Réessayez dans quelques minutes, ou écrivez au vendeur." }, { status: 429 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Question invalide." }, { status: 400 });
  if (!aiConfigured()) return NextResponse.json({ error: "L'assistant n'est pas disponible pour le moment. Écrivez au vendeur." }, { status: 503 });
  const sb = await supabaseServer();
  const { data: prod } = await sb.from("products").select("title, description, price, availability, stock, shop:shops(name, city, region, id)").eq("id", p.data.productId).eq("status", "published").maybeSingle();
  if (!prod) return NextResponse.json({ error: "Produit introuvable." }, { status: 404 });
  const shop = (Array.isArray(prod.shop) ? prod.shop[0] : prod.shop) as { name: string; city: string; region: string; id: string };
  const { data: zones } = await sb.from("shop_delivery_zones").select("name, method, regions, fee, min_days, max_days").eq("shop_id", shop.id).eq("active", true);
  const { data: rid, error: rErr } = await sb.rpc("buyer_ai_reserve", { p_product: p.data.productId });
  if (rErr) return NextResponse.json({ error: "L'assistant a atteint sa limite du jour. Écrivez au vendeur." }, { status: 429 });
  const facts = [`Produit : ${prod.title}`, `Prix : ${formatPrice(prod.price)}`,
    `Disponibilité : ${prod.availability === "in_stock" ? "en stock" : prod.availability === "on_order" ? "sur commande" : "en rupture"}${prod.stock != null ? ` (${prod.stock} en stock)` : ""}`,
    `Boutique : ${shop.name}, ${shop.city} (${shop.region})`,
    `Livraison : ${(zones ?? []).map((z) => `${z.name} (${z.method === "pickup" ? "retrait" : "livraison"}${z.regions?.length ? ` : ${z.regions.join(", ")}` : " : toutes régions"}, ${z.fee == null ? "frais à convenir" : z.fee === 0 ? "gratuite" : formatPrice(z.fee)}, ${z.min_days}-${z.max_days} j)`).join(" ; ") || "non précisée"}`,
    `Description : ${String(prod.description).slice(0, 2500) || "(vide)"}`].join("\n");
  try {
    const out = await getProvider().generate({ system: SYSTEM, prompt: `${facts}\n\nQuestion du client : ${p.data.question}`, schema, effort: "low", maxTokens: 600, model: "claude-haiku-5-5" });
    await sb.rpc("buyer_ai_finalize", { p_id: rid, p_ok: true, p_model: out.model, p_input_tokens: out.inputTokens, p_output_tokens: out.outputTokens, p_cost_usd: out.costUsd });
    return NextResponse.json(out.data);
  } catch (e) {
    await sb.rpc("buyer_ai_finalize", { p_id: rid, p_ok: false, p_model: null, p_input_tokens: 0, p_output_tokens: 0, p_cost_usd: 0 });
    return NextResponse.json({ error: e instanceof AiError && e.code === "IA_REFUS" ? "Je ne peux pas répondre à cette question. Écrivez au vendeur." : "L'assistant est momentanément indisponible. Écrivez au vendeur." }, { status: 503 });
  }
}
