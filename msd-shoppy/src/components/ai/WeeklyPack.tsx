"use client";
import { Icon } from "@/components/ui/Icon";
import { useState } from "react";
import { useAi } from "@/components/ai/useAi";
import { AiError, CopyBlock, Thinking, UsageLine } from "@/components/ai/AiBits";

type Out = { posts: { day: string; product: string | null; text: string; tip: string }[] };

/** Pack de 5 statuts WhatsApp pour la semaine (un clic = une génération). */
export function WeeklyPack() {
  const ai = useAi<Out>("weekly_pack");
  const [theme, setTheme] = useState("");
  return (
    <section className="card space-y-3 p-5">
      <h3 className="font-semibold">Mes 5 statuts WhatsApp de la semaine</h3>
      <p className="text-sm text-slate">Shoppy AI prépare une semaine de publications à partir de vos produits et des fêtes à venir. Publiez-en un par jour.</p>
      <input className="field" maxLength={300} value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="Facultatif : un thème (nouvelle collection, rentrée…)" aria-label="Thème de la semaine" />
      <button type="button" className="btn btn-primary press" disabled={ai.loading} onClick={() => void ai.run({ theme })}>{ai.loading ? "Préparation…" : "Préparer ma semaine"}</button>
      {ai.loading && <Thinking />}<AiError message={ai.error} /><UsageLine usage={ai.usage} cached={ai.cached} id={ai.id} />
      {ai.result && <ul className="space-y-3">{ai.result.posts.map((p, i) => (
        <li key={i} className="space-y-1"><CopyBlock label={`${p.day}${p.product ? ` · ${p.product}` : ""}`} text={p.text} />
          <p className="flex items-start gap-1.5 text-xs text-slate"><Icon name="bulb" size={14} className="mt-0.5 shrink-0 text-orange-text" />{p.tip}</p></li>))}</ul>}
    </section>
  );
}
