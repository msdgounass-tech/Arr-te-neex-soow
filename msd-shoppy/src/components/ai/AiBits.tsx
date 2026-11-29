"use client";
import { useState } from "react";
import { copyText } from "@/lib/clipboard";
import { Icon } from "@/components/ui/Icon";
import { toast } from "@/components/ui/toast";
import { aiFeedbackAction } from "@/app/actions/ai";

export function CopyBlock({ label, text, onTranslate }: { label: string; text: string; onTranslate?: (target: "en" | "wo" | "fr") => void }) {
  const [value, setValue] = useState(text);
  return (
    <div className="rounded-2xl border border-line p-3">
      <div className="mb-2 flex items-center justify-between gap-2"><b className="text-sm">{label}</b>
        <div className="flex gap-1">
          {onTranslate && <><button type="button" className="chip press" onClick={() => onTranslate("en")}>EN</button><button type="button" className="chip press" onClick={() => onTranslate("wo")}>Wolof</button></>}
          <button type="button" className="chip press" onClick={async () => { const ok = await copyText(value); toast(ok ? "Copié" : "Copie impossible : sélectionnez le texte et copiez-le à la main.", ok ? "success" : "error"); }}><Icon name="copy" size={14} /> Copier</button>
        </div></div>
      <textarea className="field min-h-24 text-sm" value={value} onChange={(e) => setValue(e.target.value)} aria-label={`${label} (modifiable)`} />
    </div>
  );
}

export function AiError({ message }: { message: string | null }) {
  if (!message) return null;
  return <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{message}</p>;
}

/** Quota lisible (« Il vous reste 18 fiches ce mois-ci ») et retour « utile / pas utile » pour améliorer Shoppy AI. */
export function UsageLine({ usage, cached, id }: { usage: { used: number; quota: number; unit?: string } | null; cached: boolean; id?: number | null }) {
  const [vote, setVote] = useState<1 | -1 | null>(null);
  const left = usage ? Math.max(0, usage.quota - usage.used) : null;
  const low = usage && left != null && left <= Math.ceil(usage.quota * 0.2);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      {cached ? <span className="text-slate">Résultat déjà généré récemment : resservi sans consommer votre quota.</span>
        : usage ? <span className={low ? "font-semibold text-warning" : "text-slate"}>Il vous reste {left} {usage.unit ?? "générations"} ce mois-ci.</span> : <span />}
      {id && (vote ? <span className="text-slate">Merci pour votre avis.</span> : (
        <span className="flex items-center gap-1"><span className="text-slate">Utile ?</span>
          {([1, -1] as const).map((v) => <button key={v} type="button" aria-label={v === 1 ? "Utile" : "Pas utile"} className="press rounded-full px-2 py-1 hover:bg-mist"
            onClick={() => { setVote(v); void aiFeedbackAction(id, v); }}><Icon name={v === 1 ? "thumbs-up" : "thumbs-down"} size={16} /></button>)}</span>))}
    </div>
  );
}

export function Thinking({ label = "Shoppy AI prépare votre proposition…" }: { label?: string }) {
  return <p role="status" className="flex items-center gap-2 text-sm text-slate"><span className="h-2 w-2 animate-pulse rounded-full bg-orange" />{label}</p>;
}
