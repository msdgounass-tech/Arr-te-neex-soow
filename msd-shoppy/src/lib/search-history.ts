"use client";
// Historique local (dans ce navigateur uniquement) : recherches et produits consultés.
const SEARCH = "msd-search-history", VIEWS = "msd-recent-views";
export type RecentView = { slug: string; title: string; price: number; image: string | null };
const read = <T,>(k: string): T[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (k: string, v: unknown[]) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } };
export const readSearches = () => read<string>(SEARCH);
export function saveSearch(q: string) { const t = q.trim().slice(0, 60); if (t.length < 2) return; write(SEARCH, [t, ...readSearches().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 10)); }
export const clearSearches = () => write(SEARCH, []);
export const readViews = () => read<RecentView>(VIEWS);
export function saveView(v: RecentView) { write(VIEWS, [v, ...readViews().filter((x) => x.slug !== v.slug)].slice(0, 12)); }
export const clearViews = () => write(VIEWS, []);
