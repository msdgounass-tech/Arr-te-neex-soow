"use client";
import { useEffect, useRef, useState } from "react";
import { dur, ease } from "@/lib/motion/tokens";
import { formatPrice } from "@/lib/format";

const FORMAT = { number: (n: number) => new Intl.NumberFormat("fr-FR").format(n), money: formatPrice };

/**
 * Chiffre qui défile jusqu'à sa valeur, une seule fois à l'affichage (0,6 s, courbe ease.out).
 * Désactivé si l'utilisateur a demandé moins d'animations ; la valeur finale est toujours lisible (rendu serveur + lecteurs d'écran).
 */
export function CountUp({ value, kind = "number" }: { value: number; kind?: keyof typeof FORMAT }) {
  const format = FORMAT[kind];
  const [shown, setShown] = useState(value);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || value === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    done.current = true;
    const [, y1, , y2] = ease.out; // approximation cubique de ease.out
    const curve = (t: number) => { const u = 1 - t; return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t; };
    const start = performance.now(), total = dur.count * 1000;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / total);
      setShown(Math.round(value * curve(t)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    setShown(0); raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span aria-label={format(value)}><span aria-hidden="true" className="tabular-nums">{format(shown)}</span></span>;
}
