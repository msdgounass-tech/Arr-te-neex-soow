import { supabaseServer } from "@/lib/supabase/server";
import { Locked } from "@/components/ai/Locked";
import { PageTitle } from "@/components/ui/bits";
import type { MyShop } from "@/lib/auth";
import type { Level } from "@/lib/plans";

export interface Gate { level: Level; quota: number }

/** Niveau et plafond d'un outil pour la boutique (lus en base) ; affiche la suggestion de formule si l'outil n'est pas inclus. */
export async function toolGate(mine: MyShop, feature: string): Promise<Gate> {
  const sb = await supabaseServer();
  const [{ data: level }, { data: quota }] = await Promise.all([
    sb.rpc("shop_feature_level", { p_shop: mine.shop.id, p_feature: feature }),
    sb.rpc("shop_feature_quota", { p_shop: mine.shop.id, p_feature: feature })]);
  return { level: (level ?? "none") as Level, quota: Number(quota ?? 0) };
}

export async function LockedTool({ title, subtitle, feature, expired }: { title: string; subtitle: string; feature: string; expired: boolean }) {
  const sb = await supabaseServer();
  const { data: matrix } = await sb.from("plan_features").select("plan_code, feature, level");
  return <div className="space-y-4"><PageTitle title={title} subtitle={subtitle} /><Locked feature={feature} matrix={(matrix ?? []) as never} expired={expired} /></div>;
}

/** Jauge d'utilisation : « 2 sur 10 ». */
export function Usage({ used, quota, label }: { used: number; quota: number; label: string }) {
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-baseline justify-between gap-3 text-sm"><span className="text-slate">{label}</span><b>{used} / {quota}</b></div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-mist"><div className="h-full rounded-full bg-orange-strong" style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
