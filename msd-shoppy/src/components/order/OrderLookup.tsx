"use client";
import Image from "next/image";
import { useEffect, useState, useTransition } from "react";
import { lookupOrderAction, type GuestOrder } from "@/app/actions/orders";
import { OrderTimeline, StatusPill } from "@/components/order/status";
import { ContactButtons } from "@/components/product/ContactButtons";
import { formatDate, formatPrice } from "@/lib/format";

const PAY: Record<string, string> = { cash_on_delivery: "À la livraison ou au retrait", wave_direct: "Wave, directement au vendeur", orange_money_direct: "Orange Money, directement au vendeur" };

/** Suivi sans compte : numéro de commande + code secret. Rien n'est mémorisé sur le serveur. */
export function OrderLookup() {
  const [number, setNumber] = useState(""); const [code, setCode] = useState("");
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (n: string, c: string) => start(async () => {
    setError(null);
    const r = await lookupOrderAction(n, c);
    if (r.ok && r.data) setOrder(r.data); else { setOrder(null); setError(r.ok ? "Commande introuvable." : r.error); }
  });
  // Lien « Voir le suivi » : numéro et code passés après le # (jamais envoyés dans l'adresse au serveur).
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const n = h.get("n"), c = h.get("c");
    if (n && c) { setNumber(n); setCode(c); history.replaceState(null, "", window.location.pathname); run(n, c); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="space-y-5">
      <form className="card grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); run(number, code); }}>
        <div><label className="label" htmlFor="n">Numéro de commande</label>
          <input id="n" className="field" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="MS-261128-12" autoCapitalize="characters" autoComplete="off" required /></div>
        <div><label className="label" htmlFor="c">Code de suivi</label>
          <input id="c" className="field tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoComplete="off" required /></div>
        <button type="submit" className="btn btn-primary press" disabled={pending}>{pending ? "Recherche…" : "Suivre"}</button>
        {error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger sm:col-span-3">{error}</p>}
      </form>
      {order && (
        <div className="grid gap-5 md:grid-cols-[1fr_280px]">
          <div className="space-y-5">
            <section className="card p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Commande {order.number}</h2><StatusPill status={order.status} /></div>
              <p className="mb-3 text-sm text-slate">Passée le {formatDate(order.created_at, true)}{order.status_note ? ` · ${order.status_note}` : ""}</p>
              <OrderTimeline status={order.status} events={order.events.map((e) => ({ status: e.status, created_at: e.at, note: null }))} /></section>
            <section className="card p-5"><h2 className="mb-3 font-semibold">Articles</h2>
              <ul className="divide-y divide-line">{order.items.map((i, k) => (
                <li key={k} className="flex items-center gap-3 py-2 text-sm">
                  {i.image ? <Image src={i.image} alt="" width={48} height={48} className="h-12 w-12 rounded-lg object-cover" /> : <span className="h-12 w-12 rounded-lg bg-mist" />}
                  <span className="min-w-0 flex-1"><b className="block truncate">{i.title}</b>{i.variant && <span className="text-slate">{i.variant} · </span>}<span className="text-slate">× {i.quantity}</span></span>
                  <b>{formatPrice(i.line_total)}</b></li>))}</ul>
              <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
                {order.discount > 0 && <div className="flex justify-between"><dt className="text-slate">Réduction</dt><dd>− {formatPrice(order.discount)}</dd></div>}
                <div className="flex justify-between"><dt className="text-slate">Livraison{order.delivery_label ? ` (${order.delivery_label})` : ""}</dt><dd>{order.delivery_fee == null ? "à convenir" : formatPrice(order.delivery_fee)}</dd></div>
                <div className="flex justify-between text-base"><dt className="font-semibold">Total</dt><dd className="font-bold">{formatPrice(order.total)}</dd></div></dl></section>
          </div>
          <aside className="space-y-4">
            <section className="card space-y-3 p-4 text-sm"><h2 className="font-semibold">Vendeur : {order.shop.name}</h2>
              <ContactButtons shopId={order.shop.id} phone={order.shop.phone} whatsapp={order.shop.whatsapp} size="sm" message={`Bonjour ${order.shop.name}, je vous contacte au sujet de ma commande ${order.number} sur Shoppy by MSD.`} />
              <p className="text-xs text-slate">Pour modifier ou annuler la commande, contactez directement le vendeur.</p></section>
            {order.tracking_note && <section className="card border-orange-strong p-4 text-sm"><h2 className="mb-1 font-semibold">Suivi du vendeur</h2><p>{order.tracking_note}</p></section>}
            <section className="card p-4 text-sm"><h2 className="mb-2 font-semibold">Livraison</h2><p>{order.recipient_name}<br />{order.phone_hint}<br />{order.city}, {order.region}</p>
              <h2 className="mb-1 mt-3 font-semibold">Paiement</h2><p>{PAY[order.payment_method] ?? order.payment_method}</p></section>
          </aside>
        </div>
      )}
    </div>
  );
}
