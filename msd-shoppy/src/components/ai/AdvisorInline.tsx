"use client";
import { useAi } from "@/components/ai/useAi";
import { AiError, Thinking, UsageLine } from "@/components/ai/AiBits";
import { AdvisorAnswer, type AdvisorOut } from "@/components/ai/Advisor";

/** Analyse IA à la demande (un clic = un appel, jamais automatique). */
export function AdvisorInline({ question, label }: { question: string; label: string }) {
  const ai = useAi<AdvisorOut>("advisor");
  return (
    <div className="space-y-3">
      {!ai.result && <button type="button" className="btn btn-primary press" disabled={ai.loading} onClick={() => void ai.run({ question })}>{ai.loading ? "Analyse en cours…" : label}</button>}
      {ai.loading && <Thinking label="Shoppy AI analyse vos chiffres…" />}<AiError message={ai.error} />
      {ai.result && <div className="rounded-2xl bg-mist/60 p-4" aria-live="polite"><AdvisorAnswer r={ai.result} /></div>}
      <UsageLine usage={ai.usage} cached={ai.cached} id={ai.id} />
    </div>
  );
}
