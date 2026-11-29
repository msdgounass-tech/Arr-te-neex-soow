import type { Metadata } from "next";
import { CartView } from "@/components/cart/CartView";
import { CartOrdersTabs } from "@/components/cart/CartOrdersTabs";
import { getUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Panier", robots: { index: false } };

export default async function CartPage() {
  const user = await getUser();
  return (
    <div className="container-page py-5 md:py-10">
      <h1 className="sr-only">Panier</h1>
      <CartOrdersTabs active="cart" signedIn={Boolean(user)} />
      <CartView />
    </div>
  );
}
