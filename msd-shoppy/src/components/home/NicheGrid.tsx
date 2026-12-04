"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { nicheTaps, tapNiche } from "@/lib/interests";

export type NicheTile = { key: string; label: string; image: string; href: string; pin?: number };

/**
 * Catégories de l'accueil : ordre de départ = activité réelle de la plateforme (calculé par le serveur),
 * puis réordonné dans le navigateur selon les catégories que CE visiteur touche le plus. Rien n'est envoyé.
 */
export function NicheGrid({ items }: { items: NicheTile[] }) {
  const [list, setList] = useState(items);
  useEffect(() => {
    const taps = nicheTaps();
    if (!Object.keys(taps).length) return;
    // Les cases épinglées (Tendance, puis À la recherche d'emploi) gardent leur place ; le reste suit les habitudes du visiteur.
    setList([...items].map((n, i) => ({ n, i })).sort((a, b) => (a.n.pin ?? 99) - (b.n.pin ?? 99) || (taps[b.n.key] ?? 0) - (taps[a.n.key] ?? 0) || a.i - b.i).map((x) => x.n));
  }, [items]);
  return (
    <ul className="grid grid-cols-4 gap-x-2 gap-y-4 sm:grid-cols-6 lg:grid-cols-10">
      {list.map((n) => (
        <li key={n.key}>
          <Link href={n.href} onClick={() => tapNiche(n.key)} className="press group flex flex-col items-center gap-1.5 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={n.image} alt="" width={120} height={120} loading="lazy" decoding="async"
              className={`aspect-square w-full max-w-[4.5rem] rounded-2xl transition-opacity group-hover:opacity-90 ${n.image.includes("/icons3d/") ? "bg-gradient-to-br from-orange-soft to-[#f4f6f8] object-contain p-3" : "bg-[#f4f6f8] object-cover"}`} />
            <span className="line-clamp-2 text-[11.5px] font-medium leading-tight text-ink">{n.label}</span>
          </Link>
        </li>))}
    </ul>
  );
}
