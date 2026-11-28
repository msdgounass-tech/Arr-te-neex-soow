"use client";
/**
 * Copie un texte dans le presse-papiers. Certains téléphones et navigateurs refusent l'accès direct :
 * dans ce cas, repli sur la sélection d'un champ temporaire. Ne lève jamais d'erreur.
 */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* accès refusé : repli ci-dessous */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy"); ta.remove(); return ok;
  } catch { return false; }
}
