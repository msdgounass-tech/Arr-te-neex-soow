import type { Metadata } from "next";
import Link from "next/link";
import { OrderLookup } from "@/components/order/OrderLookup";
import { CartOrdersTabs } from "@/components/cart/CartOrdersTabs";
import { getUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Suivre une commande", description: "Suivez une commande passée sans compte avec son numéro et son code secret.", robots: { index: false } };

export default async function TrackPage() {
  const user = await getUser();
  return (
    <div className="container-page max-w-4xl py-6 md:py-10">
      <CartOrdersTabs active="orders" signedIn={Boolean(user)} />
      <h1 className="text-2xl font-bold md:text-3xl">Suivre une commande</h1>
      <p className="mb-6 mt-1 text-slate">Commande passée sans compte ? Saisissez son numéro et le code secret reçu à la fin de la commande.
        Vous avez un compte ? <Link href="/compte/commandes" className="link">Vos commandes sont ici</Link>.</p>
      <OrderLookup />
      <p className="mt-6 text-xs text-slate">Le code ne donne accès qu&apos;à la commande concernée. Après 5 codes incorrects, le suivi de cette commande est bloqué pendant une heure.</p>
    </div>
  );
}
