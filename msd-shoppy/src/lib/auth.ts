import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import type { Profile, Shop, Subscription, SubscriptionStatus } from "@/lib/types";

export interface SessionUser { id: string; email: string | undefined }

/** Utilisateur connecté. getClaims vérifie la signature du jeton (clés ES256) localement : pas d'aller-retour réseau à chaque page. */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  if (!isSupabaseConfigured) return null;
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  if (!c?.sub || c.is_anonymous) return null;
  return { id: c.sub, email: typeof c.email === "string" ? c.email : undefined };
});

/** « user » : compte réel ; « guest » : session invité (commande sans compte) ; null : visiteur. */
export const getSessionKind = cache(async (): Promise<"user" | "guest" | null> => {
  if (!isSupabaseConfigured) return null;
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  if (!c?.sub) return null;
  return c.is_anonymous ? "guest" : "user";
});

export async function requireUser(next: string) {
  const user = await getUser();
  if (!user) redirect(`/connexion?suite=${encodeURIComponent(next)}`);
  return user;
}

export const getProfile = cache(async (): Promise<Profile | null> => {
  const user = await getUser();
  if (!user) return null;
  const supabase = await supabaseServer();
  const { data } = await supabase.from("profiles").select("id, full_name, phone, avatar_url, notify_promotions, is_platform_admin").eq("id", user.id).maybeSingle();
  return data as Profile | null;
});

export function effectiveStatus(s: Subscription | null): SubscriptionStatus {
  if (!s) return "expired";
  const now = Date.now();
  if (s.status === "suspended" || s.status === "pending_payment") return s.status;
  if (s.status === "active" && s.current_period_end && new Date(s.current_period_end).getTime() > now) return "active";
  if (s.status === "trial" && new Date(s.trial_ends_at).getTime() > now) return "trial";
  return "expired";
}

export interface MyShop { shop: Shop; subscription: Subscription | null; status: SubscriptionStatus; canManage: boolean; isOwner: boolean; plan: string | null }

export const getMyShop = cache(async (): Promise<MyShop | null> => {
  const user = await getUser();
  if (!user) return null;
  const supabase = await supabaseServer();
  // Propriétaire, ou employé actif d'une boutique Business (my_shop_id gère les deux cas, en base).
  const { data: sid } = await supabase.rpc("my_shop_id");
  if (!sid) return null;
  const { data } = await supabase.from("shops").select("*, subscription:subscriptions(*)").eq("id", sid as string).maybeSingle();
  if (!data) return null;
  const { subscription, ...shop } = data as Shop & { subscription: Subscription | Subscription[] | null };
  const sub = Array.isArray(subscription) ? subscription[0] ?? null : subscription;
  const status = effectiveStatus(sub);
  const plan = status === "trial" ? "pro" : status === "active" ? sub?.plan_code ?? "starter" : null;
  return { shop: shop as Shop, subscription: sub, status, canManage: status === "trial" || status === "active", isOwner: (shop as Shop).owner_id === user.id, plan };
});

export async function requireAdmin() {
  await requireUser("/admin");
  const profile = await getProfile();
  if (!profile?.is_platform_admin) redirect("/compte");
  // Double authentification activée : l'administration exige une session validée par le code (la base l'exige aussi).
  const { data: aal } = await (await supabaseServer()).auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/connexion/verification?suite=/admin");
  return profile;
}

export async function requireShop() {
  await requireUser("/vendeur");
  const mine = await getMyShop();
  if (!mine) redirect("/vendre");
  return mine;
}

/** Pages réservées au propriétaire (abonnement, employés, réglages) : un employé est renvoyé au tableau de bord. */
export async function requireShopOwner() {
  const mine = await requireShop();
  if (!mine.isOwner) redirect("/vendeur?reserve=proprietaire");
  return mine;
}
