"use client";
import { useEffect, useState } from "react";

const two = (n: number) => String(n).padStart(2, "0");

/**
 * Compte à rebours d'une vente flash. Calculé uniquement après l'affichage (le texte change chaque seconde :
 * le rendre côté serveur provoquerait une différence d'hydratation). Avant cela, un espace de même taille est réservé.
 */
export function FlashCountdown({ endsAt, className = "", compact = false }: { endsAt: string; className?: string; compact?: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = now == null ? null : Math.max(0, new Date(endsAt).getTime() - now);
  if (left === 0) return <span className={className}>Vente flash terminée</span>;
  const d = left == null ? 0 : Math.floor(left / 86_400_000);
  const h = left == null ? 0 : Math.floor((left % 86_400_000) / 3_600_000);
  const m = left == null ? 0 : Math.floor((left % 3_600_000) / 60_000);
  const s = left == null ? 0 : Math.floor((left % 60_000) / 1000);
  const txt = left == null ? "--:--:--" : `${d > 0 ? `${d} j ` : ""}${two(h)}:${two(m)}:${two(s)}`;
  return <span className={`tabular-nums ${className}`} aria-label={left == null ? undefined : `Se termine dans ${txt}`}>{compact ? txt : `Se termine dans ${txt}`}</span>;
}
