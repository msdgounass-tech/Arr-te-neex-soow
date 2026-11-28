"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCart } from "@/lib/store/cart";
import { Icon } from "@/components/ui/Icon";

/** Rappel discret quand le visiteur revient avec un panier en attente depuis plus d'une heure (données de son appareil uniquement). */
export function CartReminder() {
  const lines = useCart();
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      const at = Number(localStorage.getItem("msd-cart-at") ?? 0);
      setShow(lines.length > 0 && Date.now() - at > 3600_000 && !sessionStorage.getItem("msd-cart-reminded"));
    } catch { setShow(false); }
  }, [lines.length]);
  if (!show) return null;
  const n = lines.reduce((s, l) => s + l.quantity, 0);
  return (
    <div className="container-page mt-4">
      <div className="flex items-center gap-3 rounded-2xl border border-orange/40 bg-orange-soft/60 p-3 text-sm">
        <Icon name="cart" size={20} className="shrink-0 text-orange-text" />
        <span className="flex-1">Votre panier vous attend : <b>{n} article{n > 1 ? "s" : ""}</b>.</span>
        <Link href="/panier" className="btn btn-sm btn-primary press" onClick={() => sessionStorage.setItem("msd-cart-reminded", "1")}>Voir</Link>
        <button type="button" aria-label="Fermer" className="press grid h-8 w-8 place-items-center rounded-full hover:bg-white/60" onClick={() => { sessionStorage.setItem("msd-cart-reminded", "1"); setShow(false); }}><Icon name="x" size={16} /></button>
      </div>
    </div>
  );
}
