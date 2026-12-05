import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { publicEnv, isSupabaseConfigured } from "@/lib/env";

const PROTECTED = ["/compte", "/vendeur", "/notifications", "/admin", "/reclamations"];
// Pages personnelles ou techniques : jamais indexées par les moteurs de recherche (en-tête X-Robots-Tag).
const NO_INDEX = [...PROTECTED, "/messages", "/panier", "/commande", "/favoris", "/suivi", "/comparer", "/connexion", "/inscription",
  "/mot-de-passe-oublie", "/nouveau-mot-de-passe", "/hors-ligne", "/auth", "/api", "/petites-annonces/nouvelle", "/vendre/creer"];
const under = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(p + "/"));

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const path = request.nextUrl.pathname;
  const noIndex = under(path, NO_INDEX);
  if (!isSupabaseConfigured) { if (noIndex) response.headers.set("X-Robots-Tag", "noindex, nofollow"); return response; }

  const supabase = createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // Rafraîchit la session si besoin et vérifie le jeton localement (clé publique ES256 mise en cache).
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub && under(path, PROTECTED)) {
    const url = request.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = `?suite=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  if (noIndex) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|robots.txt|sitemap.xml|sw.js|manifest.webmanifest|fonts|images).*)"],
};
