import Link from "next/link";
import { getAiAccess } from "@/lib/ai/access";
import { DataNote, Locked } from "@/components/ai/Locked";
import { AdWriter } from "@/components/ai/AdWriter";
import { WeeklyPack } from "@/components/ai/WeeklyPack";

export const metadata = { title: "Mes publicités" };

export default async function AdsPage({ searchParams }: { searchParams: Promise<{ produit?: string; brief?: string }> }) {
  const { produit, brief } = await searchParams;
  const { sb, level, matrix, plan, aiReady, mine } = await getAiAccess();
  if (level("ai_ads") === "none") return <Locked feature="ai_ads" matrix={matrix} expired={!plan} />;
  const { data: products } = await sb.from("products").select("id, title").eq("shop_id", mine.shop.id).eq("status", "published").order("updated_at", { ascending: false }).limit(100);
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold">Conseiller en publicité</h2>
      <DataNote>Shoppy AI rédige vos textes et scripts. Pour créer et lancer la publicité sur Facebook et Instagram, collez le texte dans <Link href="/vendeur/facebook-ads" className="link">Facebook Ads</Link>. TikTok et Google ne sont pas connectés.
        Pour choisir quoi promouvoir, regardez <Link href="/vendeur/ia/ventes" className="link">vos produits qui convertissent bien</Link>.</DataNote>
      {!aiReady ? <DataNote>La génération par IA n'est pas encore activée sur la plateforme.</DataNote>
        : <div className="space-y-5"><WeeklyPack /><AdWriter products={(products ?? []) as { id: string; title: string }[]} initial={produit} initialBrief={brief?.slice(0, 1500)} canTranslate={level("ai_translate") !== "none"} /></div>}
    </div>
  );
}
