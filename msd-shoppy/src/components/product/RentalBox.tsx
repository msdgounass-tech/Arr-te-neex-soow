"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Session } from "@supabase/supabase-js";
import { requestRentalAction } from "@/app/actions/rentals";
import { formatPrice } from "@/lib/format";
import { toast } from "@/components/ui/toast";
import { Icon } from "@/components/ui/Icon";
import type { RentUnit } from "@/lib/types";

const today = () => new Date(Date.now() + 0).toISOString().slice(0, 10);
const plusDays = (d: string, n: number) => new Date(new Date(d).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** Demande de location : dates, quantité, estimation (le montant final est recalculé par la base). */
export function RentalBox({ productId, price, unit, deposit, path }: { productId: string; price: number; unit: RentUnit; deposit: number | null; signedIn?: boolean; path: string }) {
  const [open, setOpen] = useState(false);
  // Page mise en cache : la session est lue dans le navigateur (compte réel requis, pas une session invitée).
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { void supabaseBrowser().auth.getSession().then(({ data }: { data: { session: Session | null } }) => setSignedIn(Boolean(data.session && !data.session.user.is_anonymous))); }, []);
  const [start, setStart] = useState(plusDays(today(), 1)); const [end, setEnd] = useState(plusDays(today(), 1));
  const [qty, setQty] = useState(1); const [phone, setPhone] = useState(""); const [msg, setMsg] = useState("");
  const [err, setErr] = useState<string | null>(null); const [done, setDone] = useState(false);
  const [pending, start2] = useTransition();
  const est = useMemo(() => {
    const days = Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86_400_000) + 1);
    const units = unit === "jour" ? days : unit === "semaine" ? Math.ceil(days / 7) : Math.ceil(days / 30);
    return { days, units, total: units * price * qty };
  }, [start, end, unit, price, qty]);
  return (
    <div className="rounded-2xl border-2 border-ink/10 bg-mist p-4">
      <p className="flex items-center gap-2 font-semibold"><Icon name="clock" size={18} /> À louer : {formatPrice(price)} / {unit}</p>
      {deposit ? <p className="mt-0.5 text-sm text-slate">Caution : {formatPrice(deposit)} (rendue au retour de l'objet)</p> : null}
      {done ? <p role="status" className="mt-3 rounded-xl bg-white p-3 text-sm">Demande envoyée. Suivez-la dans <Link href="/compte/locations" className="link">Mes locations</Link>.</p>
      : !open ? (signedIn
          ? <button type="button" className="btn btn-primary press mt-3 w-full" onClick={() => setOpen(true)}>Demander à louer</button>
          : <Link href={`/connexion?suite=${encodeURIComponent(path)}`} className="btn btn-primary press mt-3 w-full">Se connecter pour louer</Link>)
      : (
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); setErr(null);
          start2(async () => { const r = await requestRentalAction({ productId, start, end, quantity: qty, phone, message: msg });
            if (r.ok) { setDone(true); toast(r.message ?? "Demande envoyée."); } else setErr(r.error); }); }}>
          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="label">Du</span><input type="date" className="field" min={today()} value={start} onChange={(e) => { setStart(e.target.value); if (e.target.value > end) setEnd(e.target.value); }} required /></label>
            <label className="block"><span className="label">Au</span><input type="date" className="field" min={start} value={end} onChange={(e) => setEnd(e.target.value)} required /></label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="label">Quantité</span><input type="number" min={1} max={20} className="field" value={qty} onChange={(e) => setQty(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} /></label>
            <label className="block"><span className="label">Votre numéro</span><input type="tel" className="field" placeholder="77 123 45 67" value={phone} onChange={(e) => setPhone(e.target.value)} required /></label>
          </div>
          <label className="block"><span className="label">Message (facultatif)</span><textarea className="field" rows={2} maxLength={500} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Ex. pour un mariage à Thiès, livraison souhaitée" /></label>
          <p className="text-sm">Estimation : <b>{formatPrice(est.total)}</b> <span className="text-slate">({est.units} {unit}{est.units > 1 && unit !== "mois" ? "s" : ""}{qty > 1 ? ` × ${qty}` : ""}{deposit ? `, + caution ${formatPrice(deposit)}` : ""})</span></p>
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <button type="submit" className="btn btn-primary press w-full" disabled={pending}>{pending ? "Envoi…" : "Envoyer la demande"}</button>
          <p className="text-xs text-slate">Le loueur confirme la disponibilité. Le paiement et la caution se règlent directement avec lui, à la remise de l'objet.</p>
        </form>)}
    </div>
  );
}
