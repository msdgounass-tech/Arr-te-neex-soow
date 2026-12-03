import { NextResponse, type NextRequest } from "next/server";

/**
 * Transmet le chemin demandé aux pages serveur (retour après connexion) et
 * écarte tôt les visiteurs sans cookie de session des espaces privés.
 * La session elle-même est TOUJOURS vérifiée côté serveur par chaque page et action.
 */
export function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname + req.nextUrl.search;
  const headers = new Headers(req.headers);
  headers.set("x-cx-path", path.slice(0, 500));
  const isPrivate = /^\/(compte|proprietaire|admin|reserver|paiement)(\/|$)/.test(req.nextUrl.pathname);
  if (isPrivate && !req.cookies.get("cx_session") && !req.headers.get("authorization")) {
    const url = req.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = `?suite=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!_next/|api/|favicon|icon|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)"] };
