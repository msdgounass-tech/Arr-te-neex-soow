"use client";
// Préférences de navigation, gardées UNIQUEMENT dans ce navigateur (rien n'est envoyé ni enregistré sur nos serveurs).
// Elles servent à trier les catégories selon l'usage et à proposer « Pour vous » sur l'accueil.
const TAPS = "msd-niche-taps";
const readTaps = (): Record<string, number> => { try { const v = JSON.parse(localStorage.getItem(TAPS) ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
export const nicheTaps = readTaps;
export function tapNiche(key: string) {
  try { const t = readTaps(); t[key] = (t[key] ?? 0) + 1; localStorage.setItem(TAPS, JSON.stringify(t)); } catch { /* stockage indisponible */ }
}
export const clearInterests = () => { try { localStorage.removeItem(TAPS); } catch { /* rien */ } };
