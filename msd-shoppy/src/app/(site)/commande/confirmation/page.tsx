import type { Metadata } from "next";
import Link from "next/link";
import { SuccessMark } from "@/components/motion/SuccessMark";
import { GuestCodes } from "@/components/order/GuestCodes";

export const metadata: Metadata = { title: "Commande envoyée", robots: { index: false } };

export default async function ConfirmationPage({ searchParams }: { searchParams: Promise<{ n?: string; invite?: string }> }) {
  const { n, invite } = await searchParams;
  const guest = invite === "1";
  const numbers = (n ?? "").split(",").filter((x) => /^MS-\d{6}-\d+$/.test(x));
  return (
    <div className="container-page max-w-lg py-12 text-center">
      <div className="flex justify-center"><SuccessMark /></div>
      <h1 className="mt-5 text-2xl font-bold">{numbers.length > 1 ? "Commandes envoyées" : "Commande envoyée"}</h1>
      <p className="mt-2 text-slate">{guest ? "Le vendeur a été prévenu et va vous appeler pour confirmer." : `Le vendeur a été prévenu. Vous serez notifié dès qu'il confirme${numbers.length > 1 ? " chaque commande" : ""}.`}</p>
      {numbers.length > 0 && <ul className="mt-5 space-y-1">{numbers.map((x) => <li key={x} className="font-display text-lg font-bold">{x}</li>)}</ul>}
      {guest && <GuestCodes numbers={numbers} />}
      <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Link href={guest ? "/suivi" : "/compte/commandes"} className="btn btn-primary press">Suivre {numbers.length > 1 ? "mes commandes" : "ma commande"}</Link>
        <Link href="/explorer" className="btn btn-secondary press">Continuer mes achats</Link>
      </div>
    </div>
  );
}
