"use client";
import { AiBadge } from "@/components/ai/AiBadge";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { whatsappLink } from "@/lib/format";

/** « Une question sur ce produit ? » : réponse tirée de la fiche, sinon question préparée pour le vendeur sur WhatsApp. */
export function AskProduct({ productId, title, whatsapp }: { productId: string; title: string; whatsapp: string | null }) {
  const [q, setQ] = useState(""); const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ found?: boolean; answer?: string; error?: string } | null>(null);
  const wa = whatsapp ? whatsappLink(whatsapp, `Bonjour, une question sur « ${title} » (vu sur Shoppy by MSD) : ${q}`) : null;
  async function ask() {
    setBusy(true); setRes(null);
    const r = await fetch("/api/ai/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId, question: q }) }).catch(() => null);
    setRes(r ? await r.json().catch(() => ({ error: "Réponse illisible." })) : { error: "Connexion impossible." }); setBusy(false);
  }
  return (
    <section className="ai-surface mt-6 p-4" aria-labelledby="ask">
      <h2 id="ask" className="flex flex-wrap items-center gap-2 font-semibold">Une question sur ce produit ? <AiBadge label="Réponse Shoppy AI" /></h2>
      <div className="mt-2 flex gap-2">
        <input className="field" maxLength={300} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex. Est-ce disponible à Thiès ?" aria-label="Votre question"
          onKeyDown={(e) => { if (e.key === "Enter" && q.trim().length >= 3) void ask(); }} />
        <button type="button" className="btn btn-primary press shrink-0" disabled={busy || q.trim().length < 3} onClick={() => void ask()}>{busy ? "…" : "Demander"}</button>
      </div>
      {res && (
        <div className="mt-3 space-y-2 text-sm" aria-live="polite">
          {res.answer && <p className="rounded-xl bg-mist p-3">{res.answer}</p>}
          {res.error && <p className="text-slate">{res.error}</p>}
          {(res.found === false || res.error) && wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp press">Poser la question au vendeur sur WhatsApp</a>}
          {res.found && <p className="text-xs text-slate">Réponse tirée de la fiche produit. Pour toute précision, contactez le vendeur.</p>}
        </div>
      )}
    </section>
  );
}
