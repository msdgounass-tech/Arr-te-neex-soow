import Link from "next/link";
import { getAiAccess } from "@/lib/ai/access";
import { Locked } from "@/components/ai/Locked";
import { DemandDashboard, type Demand } from "@/components/ai/DemandDashboard";
import { WinningProducts } from "@/components/ai/WinningProducts";
import { SocialTrendWatch } from "@/components/ai/SocialTrendWatch";

export const metadata = { title: "Produits gagnants" };

export default async function MarketPage({ searchParams }: { searchParams: Promise<{ tout?: string; jours?: string }> }) {
  const { tout, jours } = await searchParams;
  const { sb, level, matrix, plan, mine } = await getAiAccess();
  const lv = level("market");
  if (lv === "none") return <Locked feature="market" matrix={matrix} expired={!plan} />;
  const all = tout === "1" && lv === "advanced";
  const days = [7, 30, 90].includes(Number(jours)) ? Number(jours) : 30;
  const { data } = await sb.rpc("demand_insights", { p_days: days, p_domain: all ? null : mine.shop.domain_id });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xl font-bold">Shoppy Demand Intelligence</h2>
        <nav aria-label="Période" className="flex rounded-full bg-mist p-1">{[7, 30, 90].map((d) => (
          <Link key={d} href={`/vendeur/ia/marche?jours=${d}${all ? "&tout=1" : ""}`} aria-current={d === days ? "page" : undefined}
            className={`press rounded-full px-4 py-1.5 text-sm font-semibold ${d === days ? "bg-white shadow-sm" : "text-slate"}`}>{d} j</Link>))}</nav>
      </div>
      <p className="text-sm text-slate">Ce que les clients cherchent, regardent et achètent {all ? "sur toute la marketplace" : "dans votre domaine"}.
        {lv === "advanced" && <> <Link href={all ? "/vendeur/ia/marche" : "/vendeur/ia/marche?tout=1"} className="link">{all ? "Voir mon domaine" : "Voir tous les domaines"}</Link></>}</p>
      <WinningProducts domainId={all ? null : mine.shop.domain_id} limit={lv === "basic" ? 4 : 12} />
      <SocialTrendWatch d={(data as Demand | null) ?? null} days={days} compact={lv === "basic"} />
      {data ? <DemandDashboard d={data as Demand} limited={lv === "basic"} /> : <p className="text-sm text-slate">Analyse indisponible pour le moment.</p>}
      <p className="text-sm text-slate">Pour une idée précise, demandez à <Link href="/vendeur/ia/conseiller?q=Quel+produit+devrais-je+ajouter+%C3%A0+ma+boutique+%3F" className="link">Shoppy AI</Link>.</p>
    </div>
  );
}
