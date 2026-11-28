import "server-only";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import type { SalesInsights } from "@/lib/insights";

/** Analyse des ventes, calculée une seule fois par requête même si plusieurs blocs l'affichent. */
export const getSalesInsights = cache(async (days: number) => {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("ai_sales_insights", { p_days: days });
  return data as SalesInsights | null;
});
