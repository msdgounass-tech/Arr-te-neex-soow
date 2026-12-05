import { NextResponse, type NextRequest } from "next/server";
import { getMyShop, getUser } from "@/lib/auth";
import { supabaseServerGuest } from "@/lib/supabase/server";
import { SITE } from "@/lib/site";
import { exchangeCode, graph, metaConfigured, readState, sealToken } from "@/lib/meta/graph";

export const dynamic = "force-dynamic";
const PAGE = "/vendeur/facebook-ads";
const back = (q: string) => NextResponse.redirect(`${SITE.url}${PAGE}?${q}`);

/** Retour de Facebook : vérifie l'état signé, récupère un jeton longue durée, le chiffre et l'enregistre pour la boutique. */
export async function GET(req: NextRequest) {
  if (!metaConfigured()) return back("erreur=config");
  const q = req.nextUrl.searchParams;
  if (q.get("error")) return back("erreur=refus");
  const payload = readState(q.get("state"));
  const code = q.get("code");
  if (!payload || !code) return back("erreur=etat");
  const [shopId, userId, ts] = payload.split(":");
  if (!shopId || !userId || Date.now() - Number(ts) > 15 * 60_000) return back("erreur=etat");
  const user = await getUser();
  const mine = user ? await getMyShop() : null;
  if (!user || user.id !== userId || !mine || mine.shop.id !== shopId || !mine.isOwner) return back("erreur=etat");
  try {
    const { token, expiresAt } = await exchangeCode(code, `${SITE.url}/api/meta/callback`);
    const me = await graph<{ name?: string }>("/me", token, { params: { fields: "name" } });
    const sb = await supabaseServerGuest();
    const { error } = await sb.rpc("meta_save_connection", { p_shop: shopId, p_user_name: me.name ?? "", p_token_enc: sealToken(token), p_expires: expiresAt });
    if (error) return back("erreur=enregistrement");
  } catch {
    return back("erreur=meta");
  }
  return back("connecte=1");
}
