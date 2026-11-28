import type { Metadata } from "next";
import { CheckoutForm } from "@/components/cart/CheckoutForm";
import { GuestGate } from "@/components/cart/GuestGate";
import { getProfile, getSessionKind } from "@/lib/auth";
import { getRegions } from "@/lib/queries";
import { supabaseServer } from "@/lib/supabase/server";
import type { Address } from "@/lib/types";

export const metadata: Metadata = { title: "Commander", robots: { index: false } };

export default async function CheckoutPage() {
  const kind = await getSessionKind();
  if (!kind) return (
    <div className="container-page max-w-3xl py-6 md:py-10">
      <h1 className="mb-2 text-2xl font-bold md:text-3xl">Commander</h1>
      <p className="mb-6 text-slate">Comment souhaitez-vous continuer ?</p>
      <GuestGate />
    </div>
  );
  const guest = kind === "guest";
  const sb = await supabaseServer();
  const [profile, regions, { data: addresses }] = await Promise.all([guest ? null : getProfile(), getRegions(),
    guest ? Promise.resolve({ data: [] }) : sb.from("addresses").select("*").order("is_default", { ascending: false })]);
  return (
    <div className="container-page py-6 md:py-10">
      <h1 className="mb-6 text-2xl font-bold md:text-3xl">Commander{guest ? " sans compte" : ""}</h1>
      <CheckoutForm guest={guest} regions={regions} addresses={(addresses ?? []) as Address[]} defaultName={profile?.full_name ?? ""} defaultPhone={profile?.phone ?? ""} />
    </div>
  );
}
