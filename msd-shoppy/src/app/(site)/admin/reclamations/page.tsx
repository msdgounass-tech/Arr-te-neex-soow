import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { ClaimList, type ClaimRow } from "@/components/order/ClaimList";

export const metadata = { title: "Réclamations — administration" };

export default async function AdminClaimsPage() {
  const sb = await supabaseServer();
  const { data } = await sb.from("claims").select("id, reason, status, created_at, updated_at, order:orders(number), shop:shops(name)").order("created_at", { ascending: false }).limit(200);
  return (
    <div className="space-y-5">
      <PageTitle title="Réclamations" subtitle="Les réclamations dont le client demande l'arbitrage apparaissent en premier. Chaque décision est motivée et conservée." />
      <ClaimList rows={(data ?? []) as unknown as ClaimRow[]} showShop />
    </div>
  );
}
