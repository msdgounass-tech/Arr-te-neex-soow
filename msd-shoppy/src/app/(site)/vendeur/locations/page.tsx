import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { RentalList, type Rental } from "@/components/rental/RentalList";

export const metadata = { title: "Locations" };

export default async function SellerRentalsPage() {
  const mine = await requireShop();
  const sb = await supabaseServer();
  const { data } = await sb.from("rental_requests").select("*, product:products(title, slug)").eq("shop_id", mine.shop.id).order("created_at", { ascending: false }).limit(200);
  return (
    <div className="space-y-4">
      <PageTitle title="Demandes de location" subtitle="Acceptez ou refusez, puis marquez « Objet rendu » au retour. Le paiement et la caution se règlent directement avec le client." />
      <RentalList rows={(data ?? []) as Rental[]} side="seller" />
    </div>
  );
}
