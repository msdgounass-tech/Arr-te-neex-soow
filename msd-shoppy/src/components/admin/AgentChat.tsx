"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Pill } from "@/components/ui/bits";
import { toast } from "@/components/ui/toast";
import { confirmAllAgentActionsAction, decideAgentActionAction, sendAgentMessageAction } from "@/app/actions/admin-agent";

export type ChatItem = { kind: "me" | "ai" | "note"; text: string } | { kind: "tools"; tools: string[] };
export interface AgentActionRow { id: string; tool: string; summary: string; status: "proposed" | "executed" | "rejected" | "failed"; result: string | null; created_at: string }

const SUGGESTIONS = [
  "Fais-moi le point sur la plateforme aujourd'hui.",
  "Vérifie les paiements en attente et prépare leur traitement.",
  "Quelles annonces sont à vérifier ? Propose une décision pour chacune.",
  "Y a-t-il des réclamations ou des signalements urgents ?",
  "Quelles boutiques arrivent en fin d'essai cette semaine ?",
];
const STATUS: Record<AgentActionRow["status"], [string, "warning" | "success" | "neutral" | "danger"]> = {
  proposed: ["À confirmer", "warning"], executed: ["Exécutée", "success"], rejected: ["Refusée", "neutral"], failed: ["Échec", "danger"],
};

/** Texte simple avec **gras** et listes, sans HTML injecté. */
function Rich({ text }: { text: string }) {
  return <>{text.split("\n").map((line, i) => {
    const bullet = /^\s*[-*•]\s+/.test(line);
    const parts = line.replace(/^\s*[-*•]\s+/, "").replace(/^#+\s*/, "").split(/\*\*(.+?)\*\*/g);
    const content = parts.map((p, j) => (j % 2 ? <b key={j}>{p}</b> : p));
    return bullet ? <span key={i} className="flex gap-2"><span aria-hidden>•</span><span>{content}</span></span>
      : line.trim() ? <span key={i} className="block">{content}</span> : <span key={i} className="block h-2" />;
  })}</>;
}

export function AgentChat({ conversationId, items, actions, cost }: { conversationId: string | null; items: ChatItem[]; actions: AgentActionRow[]; cost: number }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const waiting = actions.filter((a) => a.status === "proposed");

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [items.length, sent]);

  const send = (msg: string) => {
    if (!msg.trim() || pending) return;
    setSent(msg); setText("");
    start(async () => {
      const r = await sendAgentMessageAction(conversationId, msg);
      if (!r.ok) { toast(r.error, "error"); setText(msg); }
      else if (r.message) toast(r.message, "success");
      setSent(null);
      const id = r.data?.id;
      if (id && id !== conversationId) router.push(`/admin/assistant?c=${id}`); else router.refresh();
    });
  };
  const decide = (id: string, approve: boolean) => {
    setBusy(id);
    start(async () => {
      const r = await decideAgentActionAction(id, approve);
      toast(r.ok ? r.message || "Fait" : r.error, r.ok ? "success" : "error");
      setBusy(null); router.refresh();
    });
  };
  const confirmAll = () => {
    if (!conversationId) return;
    setBusy("all");
    start(async () => {
      const r = await confirmAllAgentActionsAction(conversationId);
      toast(r.ok ? r.message || "Fait" : r.error, r.ok ? "success" : "error");
      setBusy(null); router.refresh();
    });
  };

  return (
    <section className="card flex min-h-[28rem] flex-col overflow-hidden">
      <div className="flex-1 space-y-3 p-4 md:p-5" aria-live="polite">
        {items.length === 0 && !sent && (
          <div className="py-6 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-orange-soft text-orange-text"><Icon name="sparkles" size={24} /></span>
            <p className="mt-3 font-display text-lg font-bold">Que voulez-vous que je fasse ?</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate">Je consulte directement votre administration. Pour toute modification, je prépare l'action et vous la confirmez : rien n'est exécuté sans votre accord.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => <button key={s} type="button" onClick={() => send(s)} className="chip press text-left">{s}</button>)}
            </div>
          </div>
        )}
        {items.map((it, i) => it.kind === "tools" ? (
          <p key={i} className="flex flex-wrap items-center gap-1.5 text-xs text-slate"><Icon name="search" size={14} /> Consultation : {it.tools.join(", ")}</p>
        ) : it.kind === "note" ? (
          <p key={i} className="rounded-xl bg-mist px-3 py-2 text-xs text-slate"><Icon name="info" size={14} className="mr-1 inline" />{it.text}</p>
        ) : (
          <div key={i} className={`flex ${it.kind === "me" ? "justify-end" : ""}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${it.kind === "me" ? "bg-ink text-white" : "bg-mist"}`}><Rich text={it.text} /></div>
          </div>
        ))}
        {sent && <>
          <div className="flex justify-end"><div className="max-w-[85%] rounded-2xl bg-ink px-4 py-2.5 text-sm text-white">{sent}</div></div>
          <p className="flex items-center gap-2 text-sm text-slate"><span className="h-2 w-2 animate-pulse rounded-full bg-orange-strong" /> Shoppy AI consulte l'administration…</p>
        </>}

        {actions.length > 0 && (
          <div className="space-y-2 rounded-2xl border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b className="text-sm">Actions préparées</b>
              {waiting.length > 1 && <button type="button" onClick={confirmAll} disabled={pending} className="btn btn-primary press !py-1.5 text-sm">
                <Icon name="check" size={16} />{busy === "all" ? "Exécution…" : `Tout confirmer (${waiting.length})`}</button>}
            </div>
            <ul className="space-y-2">{actions.map((a) => {
              const [label, tone] = STATUS[a.status];
              return (
                <li key={a.id} className="rounded-xl bg-mist p-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2"><span className="flex-1">{a.summary}</span><Pill tone={tone}>{label}</Pill></div>
                  {a.result && a.status !== "proposed" && <p className="mt-1 text-xs text-slate">{a.result}</p>}
                  {a.status === "proposed" && (
                    <div className="mt-2 flex gap-2">
                      <button type="button" onClick={() => decide(a.id, true)} disabled={pending} className="btn btn-primary press !py-1.5 text-sm"><Icon name="check" size={16} />{busy === a.id ? "…" : "Confirmer"}</button>
                      <button type="button" onClick={() => decide(a.id, false)} disabled={pending} className="btn btn-secondary press !py-1.5 text-sm"><Icon name="x" size={16} />Refuser</button>
                    </div>)}
                </li>);
            })}</ul>
          </div>
        )}
        <div ref={end} />
      </div>
      <form className="flex items-end gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <label className="sr-only" htmlFor="agent-input">Votre demande</label>
        <textarea id="agent-input" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4000}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
          placeholder="Ex. : valide les paiements Wave dont la référence est correcte, puis fais-moi un résumé."
          className="field min-h-12 flex-1 resize-none" />
        <button className="btn btn-primary press" disabled={pending || !text.trim()} aria-label="Envoyer"><Icon name="chevron-right" size={20} /></button>
      </form>
      {cost > 0 && <p className="px-4 pb-2 text-right text-[11px] text-slate">Coût estimé de cette conversation : {cost.toFixed(3)} $</p>}
    </section>
  );
}
