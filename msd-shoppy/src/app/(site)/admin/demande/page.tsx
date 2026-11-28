import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { DemandDashboard, type Demand } from "@/components/ai/DemandDashboard";

export const metadata = { title: "Demand Intelligence" };

export default async function AdminDemandPage({ searchParams }: { searchParams: Promise<{ jours?: string }> }) {
  const { jours } = await searchParams;
  const days = [7, 30, 90].includes(Number(jours)) ? Number(jours) : 30;
  const sb = await supabaseServer();
  const { data } = await sb.rpc("demand_insights", { p_days: days, p_domain: null });
  return (
    <div className="space-y-5">
      <PageTitle title="Shoppy Demand Intelligence" subtitle="La demande de toute la marketplace : recherches, consultations, paniers, commandes." />
      <nav aria-label="Période" className="flex w-fit rounded-full bg-mist p-1">{[7, 30, 90].map((d) => (
        <Link key={d} href={`/admin/demande?jours=${d}`} aria-current={d === days ? "page" : undefined}
          className={`press rounded-full px-4 py-1.5 text-sm font-semibold ${d === days ? "bg-white shadow-sm" : "text-slate"}`}>{d} jours</Link>))}</nav>
      {data ? <DemandDashboard d={data as Demand} /> : <p className="text-sm text-slate">Analyse indisponible.</p>}
    </div>
  );
}
