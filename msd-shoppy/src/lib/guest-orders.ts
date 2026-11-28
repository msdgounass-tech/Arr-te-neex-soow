"use client";
// Commandes passées sans compte sur cet appareil : numéro + code secret, gardés seulement dans le navigateur
// (pour afficher les codes après l'envoi et rattacher les commandes si le client crée ensuite un compte).
export type GuestOrderRef = { number: string; code: string; shop?: string; at: number };
const KEY = "msd-guest-orders";

export function readGuestOrders(): GuestOrderRef[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => x?.number && x?.code) : []; } catch { return []; }
}
export function writeGuestOrders(list: GuestOrderRef[]) {
  try { if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(-30))); else localStorage.removeItem(KEY); } catch { /* stockage indisponible */ }
}
export function rememberGuestOrders(placed: { number: string; code?: string; shop: string }[], phone: string) {
  const now = Date.now();
  const fresh = placed.filter((o) => o.code).map((o) => ({ number: o.number, code: o.code!, shop: o.shop, at: now }));
  writeGuestOrders([...readGuestOrders().filter((g) => !fresh.some((f) => f.number === g.number)), ...fresh]);
  try { sessionStorage.setItem("msd-last-phone", phone.replace(/\D/g, "").slice(-9)); } catch { /* navigation privée */ }
}
