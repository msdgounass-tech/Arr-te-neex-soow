import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

/** Après connexion : page demandée si précisée, sinon administration (admin), espace vendeur (boutique) ou compte. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const suite = url.searchParams.get("suite");
  const go = (p: string) => NextResponse.redirect(new URL(p, url.origin));
  const safeSuite = suite && /^\/(?![\/\\])/.test(suite) && suite !== "/compte" && !/^\/(connexion|inscription)(\/|\?|$)/.test(suite) ? suite : null;
  const sb = await supabaseServer();
  const { data } = await sb.auth.getClaims();
  const user = data?.claims?.sub ? { id: data.claims.sub } : null;
  if (!user) return go(`/connexion${safeSuite ? `?suite=${encodeURIComponent(safeSuite)}` : ""}`);
  if (safeSuite) return go(safeSuite);
  const [{ data: profile }, { data: shop }] = await Promise.all([
    sb.from("profiles").select("is_platform_admin").eq("id", user.id).maybeSingle(),
    sb.from("shops").select("id").eq("owner_id", user.id).maybeSingle()]);
  if (profile?.is_platform_admin) return go("/admin");
  if (shop) return go("/vendeur");
  const { data: staff } = await sb.rpc("my_staff_shop");
  if (staff) return go("/vendeur");
  return go("/compte");
}
