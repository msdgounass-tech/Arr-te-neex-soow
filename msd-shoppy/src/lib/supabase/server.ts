import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";

/** Client lié à la session de l'utilisateur (RLS appliquée). */
export async function supabaseServer(extraHeaders?: Record<string, string>) {
  const store = await cookies();
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    ...(extraHeaders ? { global: { headers: extraHeaders } } : {}),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Appel depuis un composant serveur : le middleware rafraîchit la session.
        }
      },
    },
  });
}

/**
 * Client utilisé pour la commande sans compte : il transmet la clé serveur GUEST_ORDER_KEY, que la base exige
 * pour accepter une commande d'invité (les appels directs à l'API, sans passer par le site, sont refusés).
 */
export async function supabaseServerGuest() {
  const key = process.env.GUEST_ORDER_KEY;
  return supabaseServer(key ? { "x-shoppy-guest-key": key } : undefined);
}
