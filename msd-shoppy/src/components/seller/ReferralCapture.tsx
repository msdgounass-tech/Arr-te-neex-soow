"use client";
import { useEffect } from "react";
import { setReferrerAction } from "@/app/actions/seller";

/** Mémorise ?parrain=CODE à l'arrivée, puis l'applique une seule fois quand la boutique existe. */
export function ReferralCapture({ apply = false }: { apply?: boolean }) {
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("parrain");
      if (q && /^[A-Za-z0-9]{6}$/.test(q)) localStorage.setItem("msd-parrain", q.toUpperCase());
      const saved = localStorage.getItem("msd-parrain");
      if (apply && saved) { localStorage.removeItem("msd-parrain"); void setReferrerAction(saved); }
    } catch { /* stockage indisponible */ }
  }, [apply]);
  return null;
}
