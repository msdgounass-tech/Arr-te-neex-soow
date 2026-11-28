"use client";
/** Choix de la langue (français / wolof bêta), mémorisé dans un cookie. */
export function LangToggle({ lang }: { lang: "fr" | "wo" }) {
  const set = (l: string) => { document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=lax`; window.location.reload(); };
  return (
    <div className="flex items-center gap-2 text-sm" role="group" aria-label="Langue">
      {(["fr", "wo"] as const).map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} onClick={() => set(l)}
          className={`press min-h-10 rounded-full px-4 py-2 ${lang === l ? "bg-ink text-white" : "bg-mist text-ink"}`}>{l === "fr" ? "Français" : "Wolof (bêta)"}</button>))}
    </div>
  );
}
