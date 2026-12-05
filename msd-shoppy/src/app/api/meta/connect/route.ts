import { NextResponse } from "next/server";
import { getMyShop, getUser } from "@/lib/auth";
import { SITE } from "@/lib/site";
import { dialogUrl, metaConfigured, signState } from "@/lib/meta/graph";

export const dynamic = "force-dynamic";
const PAGE = "/vendeur/facebook-ads";

/** Envoie le propriétaire de la boutique vers Facebook pour autoriser Shoppy à créer des publicités sur SON compte. */
export async function GET() {
  if (!metaConfigured()) return NextResponse.redirect(`${SITE.url}${PAGE}?erreur=config`);
  const user = await getUser();
  const mine = user ? await getMyShop() : null;
  if (!user || !mine || !mine.isOwner) return NextResponse.redirect(`${SITE.url}/connexion?suite=${encodeURIComponent(PAGE)}`);
  // Comptes de démonstration partagés : la base refuserait l'enregistrement, on ne les envoie pas chez Facebook.
  if (mine.shop.is_demo) return NextResponse.redirect(`${SITE.url}${PAGE}?erreur=demo`);
  const state = signState(`${mine.shop.id}:${user.id}:${Date.now()}`);
  return NextResponse.redirect(dialogUrl(`${SITE.url}/api/meta/callback`, state));
}
