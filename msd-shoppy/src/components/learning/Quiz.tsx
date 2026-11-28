"use client";
import { useState, useTransition } from "react";
import { submitQuizAction } from "@/app/actions/learning";
import { Icon } from "@/components/ui/Icon";

type Q = { id: number; question: string; options: string[] };
type Detail = { id: number; correct: number; given: number | null; ok: boolean; explanation: string };

/** Exercice : le vendeur répond, la base corrige (les bonnes réponses ne sont jamais envoyées avant). */
export function Quiz({ lessonId, questions }: { lessonId: number; questions: Q[] }) {
  const [answers, setAnswers] = useState<(number | null)[]>(questions.map(() => null));
  const [result, setResult] = useState<{ score: number; total: number; details: Detail[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!questions.length) return null;
  const detail = (i: number) => result?.details[i];
  return (
    <section className="card space-y-5 p-5">
      <h2 className="font-semibold">Exercice</h2>
      {questions.map((q, i) => (
        <fieldset key={q.id} className="space-y-2">
          <legend className="font-medium">{i + 1}. {q.question}</legend>
          {q.options.map((o, j) => {
            const d = detail(i); const isCorrect = d && d.correct === j; const isWrong = d && d.given === j && !d.ok;
            return (
              <label key={j} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${isCorrect ? "border-success bg-success-soft" : isWrong ? "border-danger bg-danger-soft" : "border-line"}`}>
                <input type="radio" name={`q${q.id}`} checked={answers[i] === j} disabled={!!result} onChange={() => setAnswers(answers.map((a, k) => (k === i ? j : a)))} />
                <span className="flex-1">{o}</span>{isCorrect && <Icon name="check" size={16} className="text-success" />}
              </label>);
          })}
          {detail(i) && <p className={`text-sm ${detail(i)!.ok ? "text-success" : "text-danger"}`}><b>{detail(i)!.ok ? "Bonne réponse. " : "Pas tout à fait. "}</b>{detail(i)!.explanation}</p>}
        </fieldset>
      ))}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {result ? (
        <div className="flex flex-wrap items-center gap-3"><p className="font-semibold">Résultat : {result.score} / {result.total}</p>
          <button type="button" className="btn btn-secondary press" onClick={() => { setResult(null); setAnswers(questions.map(() => null)); }}>Recommencer</button></div>
      ) : (
        <button type="button" className="btn btn-primary press" disabled={pending || answers.some((a) => a == null)}
          onClick={() => start(async () => { const r = await submitQuizAction(lessonId, answers as number[]); if (r.ok) setResult(r.result); else setError(r.error); })}>
          {pending ? "Correction…" : "Valider mes réponses"}</button>
      )}
    </section>
  );
}
