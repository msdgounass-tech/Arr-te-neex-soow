"use client";
import { useState } from "react";
import type { LearningStep } from "@/lib/learning";

/** Démonstration étape par étape : une étape à la fois, navigation au clavier et au toucher. */
export function StepViewer({ steps }: { steps: LearningStep[] }) {
  const [i, setI] = useState(0);
  if (!steps.length) return null;
  const s = steps[i];
  return (
    <section className="card p-5" aria-roledescription="démonstration">
      <div className="flex items-center justify-between gap-3 text-xs font-semibold text-slate"><span>Étape {i + 1} sur {steps.length}</span>
        <span className="flex gap-1" aria-hidden="true">{steps.map((_, j) => <span key={j} className={`h-1.5 w-6 rounded-full ${j <= i ? "bg-orange-strong" : "bg-mist"}`} />)}</span></div>
      <div aria-live="polite" className="mt-3 min-h-28">{s.title && <h3 className="text-lg font-bold">{s.title}</h3>}<p className="mt-1 text-slate">{s.text}</p></div>
      <div className="mt-4 flex gap-2">
        <button type="button" className="btn btn-secondary press" disabled={i === 0} onClick={() => setI(i - 1)}>Précédent</button>
        <button type="button" className="btn btn-primary press" disabled={i === steps.length - 1} onClick={() => setI(i + 1)}>Suivant</button>
      </div>
    </section>
  );
}
