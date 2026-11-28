import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import { aiConfigured } from "@/lib/ai/provider";

/** Disponibilité du remplissage automatique de fiche, avec la raison affichée sinon. */
export async function aiFillAccess(): Promise<{ enabled: boolean; reason?: string }> {
  if (!aiConfigured()) return { enabled: false, reason: "La rédaction par IA n'est pas encore activée sur la plateforme." };
  const sb = await supabaseServer();
  const { data } = await sb.rpc("feature_level", { p_feature: "ai_content" });
  if (!data || data === "none") return { enabled: false, reason: "Incluse dans les formules Shoppy : réactivez votre abonnement pour l'utiliser." };
  return { enabled: true };
}
