"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { readGuestOrders, type GuestOrderRef } from "@/lib/guest-orders";
import { copyText } from "@/lib/clipboard";
import { toast } from "@/components/ui/toast";
import { SITE } from "@/lib/site";

/** Codes secrets des commandes que l'on vient de passer sans compte (lus dans ce navigateur uniquement). */
export function GuestCodes({ numbers }: { numbers: string[] }) {
  const [list, setList] = useState<GuestOrderRef[] | null>(null);
  const [phone, setPhone] = useState("");
  useEffect(() => {
    setList(readGuestOrders().filter((g) => numbers.includes(g.number)));
    try { setPhone(sessionStorage.getItem("msd-last-phone") ?? ""); } catch { /* navigation privée */ }
  }, [numbers]);
  if (!list) return null;
  if (!list.length) return <p className="mt-6 rounded-2xl bg-mist p-4 text-sm text-slate">Vos codes de suivi ont été affichés sur l&apos;appareil utilisé pour commander.</p>;
  const text = `Mes commandes Shoppy by MSD :\n${list.map((g) => `${g.number} — code ${g.code}`).join("\n")}\nSuivi : ${SITE.url}/suivi`;
  return (
    <section className="mt-6 rounded-2xl border-2 border-orange-strong bg-orange-soft/40 p-5 text-left">
      <h2 className="font-semibold">Votre code secret de suivi</h2>
      <p className="mt-1 text-sm text-slate">Notez-le : avec le numéro de commande, il permet de suivre cette commande depuis n&apos;importe quel téléphone. Ne le partagez pas.</p>
      <ul className="mt-3 space-y-2">{list.map((g) => (
        <li key={g.number} className="rounded-xl bg-white p-3"><span className="block text-xs text-slate">{g.number}{g.shop ? ` · ${g.shop}` : ""}</span>
          <b className="font-display text-xl tracking-widest">{g.code}</b></li>))}</ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-secondary press" onClick={async () => { const ok = await copyText(text); toast(ok ? "Codes copiés" : "Copie impossible : notez les codes à la main.", ok ? "success" : "error"); }}>Copier</button>
        {phone.length === 9 && <a className="btn btn-secondary press" target="_blank" rel="noopener noreferrer" href={`https://wa.me/221${phone}?text=${encodeURIComponent(text)}`}>M&apos;envoyer sur WhatsApp</a>}
        <Link className="btn btn-primary press" href={`/suivi#n=${encodeURIComponent(list[0].number)}&c=${encodeURIComponent(list[0].code)}`}>Voir le suivi</Link>
      </div>
      <p className="mt-4 text-sm"><b>Facultatif :</b> <Link href="/inscription?suite=/compte/commandes" className="link">créez un compte</Link> pour retrouver toutes vos commandes : celles-ci y seront rattachées automatiquement sur ce téléphone.</p>
    </section>
  );
}
