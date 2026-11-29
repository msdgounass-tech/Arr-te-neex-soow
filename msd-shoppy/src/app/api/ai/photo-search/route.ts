import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServerGuest } from "@/lib/supabase/server";
import { AiError, aiConfigured, getProvider } from "@/lib/ai/provider";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 30;

const body = z.object({ mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]), data: z.string().min(100).max(1_500_000) });
const schema = z.object({
  is_product: z.boolean().describe("false si la photo ne montre pas un objet que l'on peut acheter (personne seule, paysage, document…)"),
  query: z.string().describe("Requête de recherche en français, 2 à 5 mots, du général au précis (ex. « robe wax bleue », « téléphone samsung », « sac cuir marron »)"),
  label: z.string().describe("Ce que tu vois, en une courte phrase pour le client"),
});
const SYSTEM = `Tu aides un client d'une marketplace sénégalaise à retrouver un produit à partir d'une photo.
Identifie l'objet principal et produis une courte requête de recherche en français, avec des mots que les vendeurs utilisent
(type de produit, puis couleur ou matière si elles sont nettes, marque seulement si elle est clairement lisible).
N'invente aucune marque ni caractéristique invisible. Ne décris jamais une personne.`;

/** Recherche par photo (acheteurs) : la photo devient une requête, puis la recherche normale s'applique. La photo n'est pas conservée. */
export async function POST(req: Request) {
  if (!(await rateLimit("photo", clientIp(req.headers)))) return NextResponse.json({ error: "Trop de recherches par photo. Réessayez dans quelques minutes ou tapez votre recherche." }, { status: 429 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Photo invalide." }, { status: 400 });
  if (!aiConfigured()) return NextResponse.json({ error: "La recherche par photo n'est pas disponible pour le moment." }, { status: 503 });
  const sb = await supabaseServerGuest(); // réservation et clôture réservées au serveur (clé serveur)
  // Une photo identique déjà analysée (7 jours) est resservie sans nouvel appel payant.
  const hash = createHash("sha256").update(p.data.data).digest("hex");
  const { data: hit } = await sb.rpc("photo_search_cached", { p_hash: hash });
  const cached = hit as { query: string; label: string } | null;
  if (cached?.query) return NextResponse.json({ query: cached.query, label: cached.label ?? cached.query, cached: true });
  const { data: rid, error } = await sb.rpc("photo_search_reserve");
  if (error) return NextResponse.json({ error: error.message.includes("BUDGET_IA_ATTEINT") || error.message.includes("MODULE_DESACTIVE")
    ? "La recherche par photo n'est pas disponible pour le moment. Tapez votre recherche."
    : "La recherche par photo a atteint sa limite du jour. Tapez votre recherche." }, { status: 429 });
  // Haiku réfléchit avant de répondre : la marge de jetons doit couvrir cette réflexion (400 jetons ne suffisaient pas
  // pour certaines photos). Un second essai couvre les réponses incomplètes et les indisponibilités passagères.
  const run = () => getProvider().generate({ system: SYSTEM, prompt: "Quel produit est sur cette photo ? Donne la requête de recherche.", images: [p.data],
    schema, effort: "low", maxTokens: 2048, model: "claude-haiku-5-5" });
  try {
    let out;
    try { out = await run(); }
    catch (e) {
      if (!(e instanceof AiError) || !["IA_REPONSE_INVALIDE", "IA_INDISPONIBLE"].includes(e.code)) throw e;
      console.error(`[photo-search] premier essai : ${e.code} ${e.message.slice(0, 200)}`);
      out = await run();
    }
    await sb.rpc("photo_search_complete", { p_id: rid, p_ok: true, p_query: out.data.query, p_model: out.model, p_in: out.inputTokens, p_out: out.outputTokens, p_cost: out.costUsd,
      p_hash: out.data.is_product ? hash : null, p_label: out.data.label, p_error: null });
    if (!out.data.is_product) return NextResponse.json({ error: "Nous ne reconnaissons pas de produit sur cette photo. Essayez avec une photo du produit seul, bien éclairé." }, { status: 422 });
    return NextResponse.json({ query: out.data.query, label: out.data.label });
  } catch (e) {
    const code = e instanceof AiError ? e.code : "ERREUR";
    const detail = `${code} ${String((e as Error)?.message ?? "").slice(0, 300)}`;
    console.error(`[photo-search] échec : ${detail}`);
    await sb.rpc("photo_search_complete", { p_id: rid, p_ok: false, p_query: null, p_model: null, p_in: 0, p_out: 0, p_cost: 0, p_hash: null, p_label: null, p_error: detail });
    const message = code === "IA_REFUS" ? "Cette photo ne peut pas être analysée. Essayez avec une photo du produit seul."
      : "La recherche par photo est momentanément indisponible. Réessayez dans un instant ou tapez votre recherche.";
    return NextResponse.json({ error: message }, { status: code === "IA_REFUS" ? 422 : 503 });
  }
}
