"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";

export type Announcement = { id: string; title: string; subtitle: string; href: string; emoji: string };

/**
 * Barre d'annonces de l'accueil (gérée dans /admin/annonces) : une annonce à la fois, pleine largeur, qui défile
 * automatiquement toutes les 4 s en boucle. Glisser du doigt pour passer à la suivante ou revenir ; pause de 6 s après
 * un toucher. Sans animation de glissement si l'utilisateur a demandé de réduire les animations.
 */
export function AnnouncementCarousel({ items }: { items: Announcement[] }) {
  const [i, setI] = useState(0);
  const [reduced, setReduced] = useState(false);
  const pausedUntil = useRef(0);
  const startX = useRef<number | null>(null);
  const n = items.length;

  useEffect(() => { setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  useEffect(() => {
    if (n < 2) return;
    const t = setInterval(() => {
      if (document.hidden || Date.now() < pausedUntil.current) return;
      setI((x) => (x + 1) % n);
    }, 4000);
    return () => clearInterval(t);
  }, [n]);

  const go = (k: number) => { pausedUntil.current = Date.now() + 6000; setI(((k % n) + n) % n); };

  return (
    <section aria-label="Annonces" aria-roledescription="carrousel" className="mt-5 md:mx-auto md:max-w-2xl">
      <div className="overflow-hidden rounded-2xl shadow-[0_8px_24px_-14px_rgb(23_32_51/0.35)]"
        onTouchStart={(e) => { startX.current = e.touches[0].clientX; pausedUntil.current = Date.now() + 6000; }}
        onTouchEnd={(e) => {
          if (startX.current == null) return;
          const dx = e.changedTouches[0].clientX - startX.current; startX.current = null;
          if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1));
        }}>
        <ul className="flex" style={{ transform: `translateX(-${i * 100}%)`, transition: reduced ? "none" : "transform 500ms var(--ease-in-out, cubic-bezier(0.77, 0, 0.175, 1))" }}>
          {items.map((a, k) => (
            <li key={a.id} className="w-full shrink-0" aria-hidden={k !== i} aria-roledescription="annonce" aria-label={`${k + 1} sur ${n}`}>
              <Link href={a.href} tabIndex={k === i ? 0 : -1} className="press flex min-h-[92px] items-center gap-3 bg-white p-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-orange-soft text-orange-text" aria-hidden="true">
                  {/^[a-z-]+$/.test(a.emoji) ? <Icon name={a.emoji} size={24} /> : <Icon name="bell" size={24} />}</span>
                <span className="min-w-0 flex-1"><b className="block text-[15px] leading-snug">{a.title}</b>{a.subtitle && <span className="mt-0.5 block text-xs leading-snug text-slate">{a.subtitle}</span>}</span>
                <Icon name="chevron-right" size={18} className="shrink-0 text-slate" />
              </Link>
            </li>))}
        </ul>
      </div>
      {n > 1 && (
        <div className="mt-2 flex justify-center gap-1.5">
          {items.map((a, k) => (
            <button key={a.id} type="button" onClick={() => go(k)} aria-label={`Annonce ${k + 1}`} aria-current={k === i}
              className="grid h-6 w-6 place-items-center">
              <span className={`block h-1.5 rounded-full transition-all duration-300 ${k === i ? "w-5 bg-orange" : "w-1.5 bg-line"}`} />
            </button>))}
        </div>
      )}
    </section>
  );
}
