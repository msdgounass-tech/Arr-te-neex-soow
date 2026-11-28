// Shoppy Learning : utilitaires partagés.
export interface LearningStep { title: string; text: string }
export interface Course { id: number; slug: string; title: string; summary: string; level: "debutant" | "avance"; position: number; video_url: string | null; published: boolean }
export interface Lesson { id: number; course_id: number; slug: string; position: number; title: string; summary: string; steps: LearningStep[]; video_url: string | null;
  minutes: number; action_href: string | null; action_label: string | null; published: boolean }

/** Lien d'intégration pour YouTube / Vimeo ; null si la vidéo doit s'ouvrir dans un nouvel onglet. */
export function embedUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname.endsWith("youtube.com")) { const id = u.searchParams.get("v"); return id ? `https://www.youtube-nocookie.com/embed/${id}` : null; }
    if (u.hostname === "youtu.be") return `https://www.youtube-nocookie.com/embed${u.pathname}`;
    if (u.hostname.endsWith("vimeo.com")) { const id = u.pathname.split("/").filter(Boolean)[0]; return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null; }
  } catch { return null; }
  return null;
}

/** Saisie admin des étapes : une étape par ligne, « Titre :: texte ». */
export function parseSteps(raw: string): LearningStep[] {
  return raw.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [t, ...rest] = l.split("::");
    return rest.length ? { title: t.trim(), text: rest.join("::").trim() } : { title: "", text: t.trim() };
  });
}
export const stepsToText = (s: LearningStep[]) => s.map((x) => (x.title ? `${x.title} :: ${x.text}` : x.text)).join("\n");
export const LEVEL_NAME = { debutant: "Débutant", avance: "Avancé" } as const;
