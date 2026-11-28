"use client";
import { useEffect } from "react";
import { claimGuestOrdersAction } from "@/app/actions/orders";
import { readGuestOrders, writeGuestOrders } from "@/lib/guest-orders";
import { toast } from "@/components/ui/toast";

/** Après connexion ou inscription : rattache au compte les commandes passées sans compte sur ce téléphone. */
export function GuestOrderClaimer({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    if (!signedIn) return;
    const list = readGuestOrders();
    if (!list.length) return;
    void claimGuestOrdersAction(list.map(({ number, code }) => ({ number, code }))).then((r) => {
      if (!r.ok || !r.data) return;
      writeGuestOrders(readGuestOrders().filter((g) => !r.data!.done.includes(g.number)));
      if (r.data.claimed.length) toast(r.data.claimed.length > 1 ? `${r.data.claimed.length} commandes passées sans compte ont été ajoutées à votre compte.` : "Votre commande passée sans compte a été ajoutée à votre compte.");
    });
  }, [signedIn]);
  return null;
}
