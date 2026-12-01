"use client";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { classifiedContactAction } from "@/app/actions/classifieds";
import { whatsappLink } from "@/lib/format";

/** Le numéro n'est jamais dans la page : il est demandé au serveur, une annonce à la fois, par un compte connecté. */
export function ContactReveal({ id, title, signedIn }: { id: string; title: string; signedIn: boolean }) {
  const [phone, setPhone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!signedIn) return (
    <div className="space-y-2">
      <Link href={`/connexion?suite=/petites-annonces/${id}`} className="btn btn-primary press w-full"><Icon name="phone" size={18} /> Se connecter pour contacter</Link>
      <p className="text-center text-xs text-slate">Pour protéger les numéros, ils ne sont visibles que des membres connectés.</p>
    </div>
  );
  if (phone) {
    const pretty = phone.replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, "$1 $2 $3 $4");
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <a href={`tel:+221${phone}`} className="btn btn-secondary press"><Icon name="phone" size={18} /> {pretty}</a>
        <a href={whatsappLink(phone, `Bonjour, je vous contacte au sujet de votre annonce « ${title} » sur Shoppy by MSD.`) ?? "#"} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp press"><Icon name="whatsapp" size={18} /> WhatsApp</a>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <button type="button" className="btn btn-primary press w-full" disabled={busy} onClick={async () => {
        setBusy(true); setErr(null); const r = await classifiedContactAction(id); setBusy(false);
        if (r.ok) setPhone(r.phone); else setErr(r.error);
      }}><Icon name="phone" size={18} /> {busy ? "Patientez…" : "Voir le numéro"}</button>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
    </div>
  );
}
