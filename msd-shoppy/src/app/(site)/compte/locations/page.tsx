import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { RentalList, type Rental } from "@/components/rental/RentalList";

export const metadata: Metadata = { title: "Mes locations", robots: { index: false } };

export default async function MyRentalsPage() {
  const user = await requireUser("/compte/locations");
  const sb = await supabaseServer();
  const { data } = await sb.from("rental_requests").select("*, product:products(title, slug), shop:shops(name, slug)").eq("requester_id", user.id).order("created_at", { ascending: false }).limit(100);
  return (
    <div className="container-page max-w-2xl space-y-4 py-6 md:py-10">
      <PageTitle title="Mes locations" back="/compte" />
      <RentalList rows={(data ?? []) as Rental[]} side="buyer" />
    </div>
  );
}
