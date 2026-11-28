import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { ClaimList, type ClaimRow } from "@/components/order/ClaimList";

export const metadata = { title: "Réclamations" };

export default async function SellerClaimsPage() {
  await requireShop();
  const sb = await supabaseServer();
  const { data } = await sb.from("claims").select("id, reason, status, created_at, updated_at, order:orders(number)").order("created_at", { ascending: false }).limit(100);
  return (
    <div className="space-y-5">
      <PageTitle title="Réclamations" subtitle="Répondez sous 48 heures : un accord rapide évite l'arbitrage de Shoppy et préserve votre réputation." />
      <ClaimList rows={(data ?? []) as unknown as ClaimRow[]} />
    </div>
  );
}
